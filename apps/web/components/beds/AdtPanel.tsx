"use client";
/** Bed census of the wards and the movement of patients: admissions, transfers and discharges. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {AlertTriangle,Check,ClipboardPen,Printer,Save,Search,Send,ShieldCheck,Undo2,Wallet} from "lucide-react";
import {dischargeSummaryPrintPath} from "../../lib/print-bound/source-links";
import Link from "next/link";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {serverMessage,stateLabel,refusedMessage,refusedWith} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {EncounterPicker,PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {RefusalState} from "../app-shell/RefusalState";
import {useCallback,useEffect,useRef,useState} from "react";
import {StateMessage,facilityInputToIso,useConfirmDialog} from "../dashboards/kit";
import {Field,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {bff,uuid} from "../../lib/clinical-bff";
import act from "../shared-pickers/actions.module.css";
import bb from "./bed-board.module.css";
import {PaymentWait} from "./PaymentWait";
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";
import {PrintListLink} from "../print-lists/PrintListLink";
import {isDischargeWait,stayPaymentWords,type DischargeWaitCode,type StayPayment} from "../../lib/beds/discharge-payment.mjs";
import {DetailPanel} from "../ui/DetailPanel";
import {useCurrencyName} from "../../lib/billing-and-cashier/currency-name";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {currencyDigits} from "../../lib/currency-words";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
type Locale="en"|"fr";
type Ward={wardId:string;ward:string;name:string;bedsInService:number;bedsOutOfService:number;occupied:number;free:number;occupancyPercent:number;longestStayHours:number;averageStayHours:number};
type Census={asOf:string;wards:Ward[];facility:{bedsInService:number;occupied:number;free:number;occupancyPercent:number}};
type Throughput={facility:{admissions:number;discharged:number;deceased:number;transfersOut:number;releasedInError:number;absconded?:number;sentElsewhere?:number}};
type Los={facility:{encounters:number;meanHours?:number;medianHours?:number;minHours?:number;maxHours?:number}};
type Outcome={outcomeId:string;outcome:string;status:string;reason:string;proposedAt:string;confirmedAt:string|null;payment?:StayPayment;clearance?:{cleared:boolean;netPayableMinor:number;unbilledWipMinor:number;billedDueMinor:number;depositsHeldMinor:number;accountId?:string|null;currency:string}};
type Pending=Outcome&{encounterId:string;patientId:string;ownProposal:boolean};
type Consent={decision:string;basis:string;recordedAt:string};
const OUTCOMES=["DISCHARGED","LEFT_AGAINST_ADVICE","ABSCONDED","TRANSFERRED_OUT","DECEASED","ADMISSION_CANCELLED"] as const;
const dict={
 en:{census:"Patients in beds, admissions and discharges",readAt:"Figures as recorded at",window:"Period (days)",ward:"Ward",inService:"In service",occupied:"Occupied",free:"Free",rate:"Occupancy %",longest:"Longest stay (h)",average:"Average stay (h)",
  facility:"Facility total",admissions:"Admissions",discharged:"Discharged",deceased:"Deceased",transfers:"Moved to another bed or ward",absconded:"Left without telling anyone",sentElsewhere:"Sent to another hospital",inError:"Released in error",los:"Length of finished stays (hours)",
  encounters:"Stays",mean:"Average",median:"Middle value",min:"Shortest",max:"Longest",none:"No stay finished in this period.",
  note:"Counts cover the beds of your hospital only. No patient is named.",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these figures.",unavailable:"The figures could not be loaded.",
  disposition:"Outcome and admission consent",recordOutcome:"Record an outcome",outcome:"Outcome",reason:"Reason (3 to 500 characters)",pending:"Outcomes waiting for confirmation",noPending:"No outcome is waiting for confirmation.",review:"Review",yours:"Your proposal: another person must confirm it.",proposedAt:"Proposed",patient:"Patient",action:"Action",more:"Only the 100 oldest proposals are shown.",consentTitle:"Admission consent evidence",lastConsent:"Latest consent evidence",noConsent:"No consent evidence recorded for this encounter.",consentUnread:"Consent evidence could not be read.",needStay:"Choose the patient and the stay.",needReason:"Enter a reason of at least 3 characters.",needEvidence:"Enter the consent record reference.",GRANTED:"Granted",REFUSED:"Refused",WITHDRAWN:"Withdrawn",PATIENT:"Patient",LEGAL_REPRESENTATIVE:"Legal representative",propose:"Propose outcome",
  seen:"Last seen at",told:"Who was told",destination:"Hospital or referral number",needSeen:"Write when the patient was last seen and who was told.",needDestination:"Write the hospital or the referral number.",confirm:"Confirm outcome",withdraw:"Withdraw proposal",
  makerChecker:"An outcome is recorded, then confirmed. The same person may do both, unless your hospital asks for a second person; a death needs its own confirmation right. Confirmation ends the bed stay.",
  consentDecision:"Consent decision",consentBasis:"Consent basis",evidence:"Consent record reference",recordConsent:"Record consent evidence",
  denied:"Action refused: ",success:"Saved.",invalid:"Check the entered values.",current:"Current outcome",noOutcome:"No outcome recorded for this stay.",loading:"Loading…",confirmFor:"for",yes:"Confirm",
  openFolio:"Open patient folio",cleared:"Financially cleared",folioDue:"Outstanding balance",printDischarge:"Print discharge summary"},
 fr:{census:"Patients hospitalisés, admissions et sorties",readAt:"Chiffres enregistrés à",window:"Période (jours)",ward:"Service",inService:"En service",occupied:"Occupés",free:"Libres",rate:"Occupation %",longest:"Séjour le plus long (h)",average:"Séjour moyen (h)",
  facility:"Total de l'établissement",admissions:"Admissions",discharged:"Sorties",deceased:"Décès",transfers:"Changements de lit ou de service",absconded:"Partis sans prévenir",sentElsewhere:"Envoyés vers un autre hôpital",inError:"Libérés par erreur",los:"Durée des séjours terminés (heures)",
  encounters:"Séjours",mean:"Moyenne",median:"Médiane",min:"Le plus court",max:"Le plus long",none:"Aucun séjour terminé dans cette période.",
  note:"Les chiffres portent uniquement sur les lits de votre hôpital. Aucun patient n'est nommé.",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas de voir ces chiffres.",unavailable:"Les chiffres n'ont pas pu être chargés.",
  disposition:"Issue du séjour et consentement à l'admission",recordOutcome:"Enregistrer une issue",outcome:"Issue",reason:"Motif (3 à 500 caractères)",pending:"Issues en attente de confirmation",noPending:"Aucune issue n'attend de confirmation.",review:"Examiner",yours:"Votre proposition : une autre personne doit la confirmer.",proposedAt:"Proposée",patient:"Patient",action:"Action",more:"Seules les 100 propositions les plus anciennes sont affichées.",consentTitle:"Preuve de consentement à l'admission",lastConsent:"Dernière preuve de consentement",noConsent:"Aucune preuve de consentement enregistrée pour ce séjour.",consentUnread:"La preuve de consentement n'a pas pu être lue.",needStay:"Choisissez le patient et le séjour.",needReason:"Saisissez un motif d'au moins 3 caractères.",needEvidence:"Saisissez la référence du dossier de consentement.",GRANTED:"Accordé",REFUSED:"Refusé",WITHDRAWN:"Retiré",PATIENT:"Patient",LEGAL_REPRESENTATIVE:"Représentant légal",propose:"Proposer l'issue",
  seen:"Vu pour la dernière fois le",told:"Qui a été prévenu",destination:"Hôpital ou numéro de référence",needSeen:"Écrivez quand le patient a été vu pour la dernière fois et qui a été prévenu.",needDestination:"Écrivez l’hôpital ou le numéro de référence.",confirm:"Confirmer l'issue",withdraw:"Retirer la proposition",
  makerChecker:"Une issue est enregistrée, puis confirmée. La même personne peut faire les deux, sauf si votre hôpital demande une seconde personne ; un décès exige un droit de confirmation distinct. La confirmation met fin au séjour en lit.",
  consentDecision:"Décision de consentement",consentBasis:"Fondement du consentement",evidence:"Référence du dossier de consentement",recordConsent:"Enregistrer la preuve de consentement",
  denied:"Action refusée : ",success:"Enregistré.",invalid:"Vérifiez les valeurs saisies.",current:"Issue actuelle",noOutcome:"Aucune issue enregistrée pour ce séjour.",loading:"Chargement…",confirmFor:"pour",yes:"Confirmer",
  openFolio:"Ouvrir le folio patient",cleared:"Quitus financier valide",folioDue:"Solde dû",printDischarge:"Imprimer le résumé de sortie"}
} as const;
const n=(v:number|undefined)=>v===undefined||v===null?"—":String(v);

/** Read-only census / throughput / length-of-stay figures (M04-S04). */
export function CensusPanel({lang}:{lang:Locale}){
 useFacilityProfile();
 const t=dict[lang];
 const [days,setDays]=useState("7"),[state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading"),[notice,setNotice]=useState("");
 const [census,setCensus]=useState<Census|null>(null),[th,setTh]=useState<Throughput|null>(null),[los,setLos]=useState<Los|null>(null);
 const load=useCallback(async()=>{
  const [c,h,l]=await Promise.all([bff<Census>("beds","GET","census"),bff<Throughput>("beds","GET","throughput/"+days),bff<Los>("beds","GET","length-of-stay/"+days)]);
  const bad=[c,h,l].find(r=>!r.ok);
  if(!bad&&c.ok&&h.ok&&l.ok){setCensus(c.data);setTh(h.data);setLos(l.data);setState("ready");setNotice("");return;}
  const f=bad as {status:number;error:string};
  setNotice(serverMessage(f.error,lang));setState(f.status===401?stayOpen("ready","signin"):f.status===403?"forbidden":"error");
 },[days]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,state==="ready");
 return <div className="cx-card">
  <div className="cx-row between"><h2>{t.census}</h2>
   {state==="ready"&&<><PrintListLink list="wards" label={["Print wards","Imprimer les services"]}/><PrintListLink list="ward-activity" label={["Print activity","Imprimer l’activité"]}/></>}
   <label className={"fsel "+bb.fselControl} htmlFor="adt-days">{t.window}<select id="adt-days" value={days} onChange={e=>setDays(e.target.value)}><option>1</option><option>7</option><option>30</option><option>90</option></select></label></div>
  <p className="cx-note warn" role="note">{t.note}</p>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading} lang={lang}/>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<StateMessage kind="error" message={t.unavailable+(notice?" "+notice:"")} onRetry={()=>void load()} lang={lang}/>}
  {state==="ready"&&census&&th&&los&&<div aria-live="polite">
   <p role="status">{t.readAt} {showTime(census.asOf,{seconds:true})}</p>
   <dl className={bb.kpiStrip} aria-label={t.facility}>
    <div className={bb.kpiTile} data-tone={census.facility.free===0&&census.facility.bedsInService>0?"urgent":census.facility.occupancyPercent>=85?"warn":undefined}>
     <dt>{t.facility} · {t.rate}</dt>
     <dd>{Math.round(census.facility.occupancyPercent)}%</dd>
     <span className={bb.kpiSub}>{census.facility.occupied} / {census.facility.bedsInService} {t.inService.toLowerCase()} · {census.facility.free} {t.free.toLowerCase()}</span>
     <div className={bb.meter} aria-hidden="true"><span style={{width:`${Math.min(100,Math.round(census.facility.occupancyPercent))}%`}} data-pressure={census.facility.free===0&&census.facility.bedsInService>0?"full":census.facility.occupancyPercent>=85?"high":"ok"}/></div>
    </div>
    <div className={bb.kpiTile}>
     <dt>{t.admissions}</dt>
     <dd>{th.facility.admissions}</dd>
     <span className={bb.kpiSub}>{days} {lang==="fr"?"jours":"days"}</span>
    </div>
    <div className={bb.kpiTile}>
     <dt>{t.discharged}</dt>
     <dd>{th.facility.discharged}</dd>
     <span className={bb.kpiSub}>{t.transfers}: {th.facility.transfersOut}</span>
    </div>
    <div className={bb.kpiTile}>
     <dt>{t.mean} (h)</dt>
     <dd>{n(los.facility.meanHours)}</dd>
     <span className={bb.kpiSub}>{t.encounters}: {los.facility.encounters}</span>
    </div>
   </dl>
   <div className="cx-tb"><table className="list-rows">
    <thead><tr><th>{t.ward}</th><th>{t.inService}</th><th>{t.occupied}</th><th>{t.free}</th><th>{t.rate}</th><th>{t.longest}</th><th>{t.average}</th></tr></thead>
    <tbody>{census.wards.map(w=>{const pct=Math.round(w.occupancyPercent);const pressure=w.bedsInService>0&&w.free===0?"full":pct>=85?"high":"ok";return <tr key={w.wardId}><td data-label={t.ward}><strong>{w.ward}</strong>{w.name?` — ${w.name}`:""}</td><td data-label={t.inService}>{w.bedsInService}</td><td data-label={t.occupied}>{w.occupied}</td><td data-label={t.free}>{w.free}</td><td data-label={t.rate}><div className={bb.censusBarCell}><span>{pct}%</span><div className={bb.censusBarTrack} aria-hidden="true"><span style={{width:`${Math.min(100,pct)}%`}} data-pressure={pressure}/></div></div></td><td data-label={t.longest}>{w.longestStayHours}</td><td data-label={t.average}>{w.averageStayHours}</td></tr>;})}
     <tr><td data-label={t.ward}><strong>{t.facility}</strong></td><td data-label={t.inService}>{census.facility.bedsInService}</td><td data-label={t.occupied}>{census.facility.occupied}</td><td data-label={t.free}>{census.facility.free}</td><td data-label={t.rate}>{Math.round(census.facility.occupancyPercent)}%</td><td data-label={t.longest}>—</td><td data-label={t.average}>—</td></tr></tbody></table></div>
   <div className="cx-tb"><table className="list-rows">
    <thead><tr><th>{t.admissions}</th><th>{t.discharged}</th><th>{t.deceased}</th><th>{t.transfers}</th><th>{t.sentElsewhere}</th><th>{t.absconded}</th><th>{t.inError}</th></tr></thead>
    <tbody><tr><td data-label={t.admissions}>{th.facility.admissions}</td><td data-label={t.discharged}>{th.facility.discharged}</td><td data-label={t.deceased}>{th.facility.deceased}</td><td data-label={t.transfers}>{th.facility.transfersOut}</td><td data-label={t.sentElsewhere}>{th.facility.sentElsewhere??0}</td><td data-label={t.absconded}>{th.facility.absconded??0}</td><td data-label={t.inError}>{th.facility.releasedInError}</td></tr></tbody></table></div>
   <h3>{t.los}</h3>
   {!los.facility.encounters?<p role="status">{t.none}</p>:<div className="cx-tb"><table className="list-rows">
    <thead><tr><th>{t.encounters}</th><th>{t.mean}</th><th>{t.median}</th><th>{t.min}</th><th>{t.max}</th></tr></thead>
    <tbody><tr><td data-label={t.encounters}>{los.facility.encounters}</td><td data-label={t.mean}>{n(los.facility.meanHours)}</td><td data-label={t.median}>{n(los.facility.medianHours)}</td><td data-label={t.min}>{n(los.facility.minHours)}</td><td data-label={t.max}>{n(los.facility.maxHours)}</td></tr></tbody></table></div>}
  </div>}
 </div>;
}

/** What to do next when the service refuses an outcome. */
const OUTCOME_REFUSED:Record<string,{en:string;fr:string}>={
 outcome_exists:{en:"this stay already has an outcome. Confirm it, or withdraw it before recording another one.",fr:"ce séjour a déjà une issue. Confirmez-la, ou retirez-la avant d’en enregistrer une autre."},
 outcome_final:{en:"this outcome was already confirmed or withdrawn. Open the stay again to see it.",fr:"cette issue est déjà confirmée ou retirée. Rouvrez le séjour pour la voir."},
 maker_checker_required:{en:"your hospital asks for a second person: somebody else must confirm this outcome.",fr:"votre hôpital demande une seconde personne : quelqu’un d’autre doit confirmer cette issue."},
 encounter_closed:{en:"this visit is already closed. No other outcome can be recorded for it.",fr:"cette visite est déjà close. Aucune autre issue ne peut y être enregistrée."},
};
/** What is written for one stay only. */
const EMPTY_WORDS={outcome:"DISCHARGED" as typeof OUTCOMES[number],reason:"",seen:"",told:"",destination:"",evidence:""};
/** Outcome (discharged / left against advice / deceased / admission cancelled) and admission-consent evidence (M04-S05). The record service refuses the proposer only when the hospital asks for a second person (rule encounter.outcome_second_person). */
export function DispositionPanel({lang}:{lang:Locale}){
 const billingOn=useModuleOn("M19");   // no folio to open when billing is switched off
 const profile=useFacilityProfile();
 const t=dict[lang];
 // The hospital's name for the currency (M19 setting); the ISO code when the setting cannot be read.
 const currencyName=useCurrencyName(lang);
 const [f,setF]=useState({encounter:"",patient:"",outcome:"DISCHARGED" as typeof OUTCOMES[number],reason:"",seen:"",told:"",destination:"",decision:"GRANTED",basis:"PATIENT",evidence:""});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[current,setCurrent]=useState<Outcome|null>(null);
 const [clearanceBlockedOutcome,setClearanceBlockedOutcome]=useState<{route:string;code:DischargeWaitCode}|null>(null);
 const [pending,setPending]=useState<{items:Pending[];truncated:boolean}|null>(null),[failed,setFailed]=useState<ReadFailure|null>(null),[reading,setReading]=useState(true);
 const [consentNow,setConsentNow]=useState("");
 // The outcome and consent forms open in the detail panel, from a pending row ("Review") or from "Record an outcome", never under the list.
 const [formOpen,setFormOpen]=useState(false);
 const who=usePatientIdentities([...(pending?.items??[]).map(x=>x.patientId),...(uuid.test(f.patient)?[f.patient]:[])]);
 const {ask,dialog}=useConfirmDialog(lang);
 /** Proposing or confirming how a stay ended names the patient and the outcome first. */
 const sure=(label:string,outcome:string,danger=false)=>ask({title:label,message:label+" ("+stateLabel(outcome,lang)+") "+t.confirmFor+" "+patientLabel(who[f.patient],lang)+(lang==="fr"?" ?":"?"),confirmLabel:t.yes,tone:danger?"danger":"primary"});
 const loadPending=useCallback(async()=>{
  const r=await bff<{items:Pending[];truncated:boolean}>("beds","GET","outcomes-pending");
  if(r.ok&&Array.isArray(r.data.items)){setPending(r.data);setFailed(null);}
  else{setPending(null);setFailed(r.ok?{status:503,code:"unavailable"}:{status:r.status,code:r.error});}
  setReading(false);
 },[]);
 useEffect(()=>{void loadPending();},[loadPending]);
 useAutoRefresh(loadPending,!busy);
 // HAZ-23: the stay now on the form. An answer about the stay before, arriving late, is dropped: its outcome could otherwise be confirmed here.
 const stayNow=useRef("");stayNow.current=f.encounter;
 const readOutcome=useCallback(async(encounter:string)=>{
  const r=await bff<Outcome>("beds","GET","outcome/"+encounter.toLowerCase());
  if(stayNow.current!==encounter)return;
  if(r.ok){setCurrent(r.data);return;}
  setCurrent(null);setNotice(r.status===404?t.noOutcome:refusedMessage(t.denied,r.error,lang));
 },[t,lang]);
 const readConsent=useCallback(async(encounter:string)=>{
  const r=await bff<Consent>("beds","GET","consent/"+encounter.toLowerCase());
  if(stayNow.current!==encounter)return;
  setConsentNow(r.ok?t.lastConsent+": "+(t[r.data.decision as "GRANTED"]??"—")+" · "+(t[r.data.basis as "PATIENT"]??"—")+" · "+showTime(r.data.recordedAt):r.status===404?t.noConsent:t.consentUnread);
 },[t]);
 // A change of stay clears the earlier stay's outcome and consent before the new ones are read.
 // The cashier's wait goes too: kept, "Free the bed" would confirm the outcome of the patient before.
 useEffect(()=>{setCurrent(null);setConsentNow("");setNotice("");setClearanceBlockedOutcome(null);if(uuid.test(f.encounter)){void readOutcome(f.encounter);void readConsent(f.encounter);}},[f.encounter,readOutcome,readConsent]);
 // One command id per intent (route + inputs): a retry after a lost or 5xx answer replays the same command, so an outcome or consent is
 // never recorded twice; a definite answer settles it. `withCommand` false sends the key only as the Idempotency-Key header.
 const run=async(route:string,body:object,withCommand=true)=>{
  if(busy)return false;setBusy(true);setNotice("");setClearanceBlockedOutcome(null);
  try{
   const intent=requestIntent("POST","beds/"+route,body);
   const commandId=clientIntents.id(intent);
   const r=await bff<Record<string,unknown>>("beds","POST",route,{body:withCommand?{commandId,...body}:body,idempotencyKey:commandId});
   clientIntents.settle(intent,r.status);
   if(!r.ok){
    if(isDischargeWait(r.error)&&route.startsWith("outcome-confirm/"))setClearanceBlockedOutcome({route,code:r.error});
    setNotice(refusedWith(t.denied,r.error,OUTCOME_REFUSED[r.error]?.[lang]??serverMessage(r.error,lang)));
    return false;
   }
   setNotice(t.success);
   announceQueueChanged();
   await loadPending();return true;
  }finally{setBusy(false);}
 };
 const chosen=uuid.test(f.encounter)&&uuid.test(f.patient);
 const seenAt=f.seen?facilityInputToIso(f.seen,profile.timeZone||undefined):null;
 const proposeWhy=!chosen?t.needStay:f.reason.trim().length<3?t.needReason:f.outcome==="ABSCONDED"&&(!seenAt||f.told.trim().length<3)?t.needSeen:f.outcome==="TRANSFERRED_OUT"&&f.destination.trim().length<3?t.needDestination:"";
 const consentWhy=!chosen?t.needStay:f.evidence.trim().length<3?t.needEvidence:"";
 const propose=async()=>{
  if(proposeWhy){setNotice(proposeWhy);return;}
  if(!await sure(t.propose,f.outcome,f.outcome==="DECEASED"))return;
  if(await run("outcome/"+f.encounter.toLowerCase(),{patientId:f.patient.toLowerCase(),outcome:f.outcome,reason:f.reason.trim(),...(f.outcome==="ABSCONDED"?{lastSeenAt:seenAt,told:f.told.trim()}:f.outcome==="TRANSFERRED_OUT"?{destination:f.destination.trim()}:{})}))await readOutcome(f.encounter);
 };
 /** "Review" on a row: that patient's stay, without the words written for another one. */
 const review=(p:Pending)=>{setF(s=>({...s,...(p.encounterId===f.encounter?{}:EMPTY_WORDS),patient:p.patientId,encounter:p.encounterId}));setFormOpen(true);};
 const settle=async(kind:"outcome-confirm"|"outcome-withdraw")=>{
  if(!current){setNotice(t.invalid);return;}
  if(kind==="outcome-confirm"&&!await sure(t.confirm,current.outcome,current.outcome==="DECEASED"))return;
  if(await run(kind+"/"+current.outcomeId,{},kind==="outcome-confirm"))await readOutcome(f.encounter);
 };
 const consent=async()=>{
  if(consentWhy){setNotice(consentWhy);return;}
  if(await run("consent/"+f.encounter.toLowerCase(),{patientId:f.patient.toLowerCase(),decision:f.decision,basis:f.basis,evidenceRef:f.evidence.trim()})){setF(s=>({...s,evidence:""}));await readConsent(f.encounter);}
 };
 return <div className="cx-card"><div className="cx-row between"><h2>{t.disposition}</h2>
  <PrintRowsButton lang={lang} disabled={!pending?.items.length} make={()=>({title:t.pending,warnings:[pending?.truncated&&t.more],cols:[t.patient,t.outcome,t.reason,t.proposedAt],
   rows:(pending?.items??[]).map(p=>[{text:patientLabel(who[p.patientId],lang),strong:true},{text:stateLabel(p.outcome,lang),note:stayPaymentWords(p.payment,lang)||null},p.reason,showTime(p.proposedAt)])})}/>
  <button type="button" className="button-secondary" data-open-outcome="" aria-haspopup="dialog" onClick={()=>setFormOpen(true)}><ClipboardPen aria-hidden="true"/>{t.recordOutcome}</button></div>
  <p className="cx-note warn" role="note">{t.makerChecker}</p>
  <h3>{t.pending}</h3>
  {!pending?<UnreadList failure={failed} reading={reading}/>:!pending.items.length?<p role="status">{t.noPending}</p>:<div className="list-rows-wrap"><table className="list-rows">
   <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.outcome}</th><th scope="col">{t.reason}</th><th scope="col">{t.proposedAt}</th><th scope="col">{t.action}</th></tr></thead>
   <tbody>{pending.items.map(p=><tr key={p.outcomeId} data-handed={f.encounter===p.encounterId||undefined}><td data-label={t.patient} data-primary="">{patientLabel(who[p.patientId],lang)}</td><td data-label={t.outcome}>{stateLabel(p.outcome,lang)}{stayPaymentWords(p.payment,lang)&&<><br/><small>{stayPaymentWords(p.payment,lang)}</small></>}</td><td data-label={t.reason}>{p.reason}</td><td data-label={t.proposedAt} data-time="">{showTime(p.proposedAt)}{p.ownProposal&&<><br/><small>{t.yours}</small></>}</td>
    <td data-action=""><button className="button-open" type="button" aria-pressed={f.encounter===p.encounterId} aria-label={t.review+": "+patientLabel(who[p.patientId],lang)} disabled={busy} aria-haspopup="dialog" onClick={()=>review(p)}><Search aria-hidden="true"/>{t.review}</button></td></tr>)}</tbody></table></div>}
  {pending?.truncated&&<p role="note">{t.more}</p>}
  <div aria-live="polite">{notice&&<p className="cx-note" role="status">{notice}</p>}</div>
  <DetailPanel open={formOpen} onClose={()=>setFormOpen(false)} title={uuid.test(f.patient)?t.disposition+" · "+patientLabel(who[f.patient],lang):t.disposition} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
  {notice&&<p className="cx-note" role="status">{notice}</p>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.disposition} columns={2}>
    <PatientPicker id="dp-pat" lang={lang} value={f.patient} onChange={v=>setF(s=>({...s,patient:v,encounter:""}))}/>
    <EncounterPicker id="dp-enc" lang={lang} patient={f.patient} value={f.encounter} onChange={v=>setF(s=>({...s,encounter:v}))}/>
   </FormSection>
   {current&&<p role="status">{t.current}: <strong>{stateLabel(current.outcome,lang)}</strong> · {stateLabel(current.status,lang)} · {current.reason} · {showTime(current.confirmedAt??current.proposedAt)}</p>}
   {(()=>{const href=current?dischargeSummaryPrintPath(f.encounter,current.status,current.outcome):"";return href?<p><a className={act.secondary+" button"} href={href}><Printer aria-hidden="true"/>{t.printDischarge}</a></p>:null;})()}
   {current&&stayPaymentWords(current.payment,lang)&&!clearanceBlockedOutcome&&<p className="cx-note warn" role="status">{stayPaymentWords(current.payment,lang)}</p>}
   {current?.clearance&&uuid.test(f.patient)&&<div className={"cx-note "+(current.clearance.cleared?"ok":"warn")+" "+bb.clearanceBox} data-cleared={current.clearance.cleared?"true":"false"}>
    <div className={bb.clearanceMeta}>
     {current.clearance.cleared?<ShieldCheck size={16} aria-hidden="true"/>:<AlertTriangle size={16} aria-hidden="true"/>}
     <strong>{current.clearance.cleared?t.cleared:`${t.folioDue}: ${formatMinor(current.clearance.netPayableMinor,currencyDigits(current.clearance.currency),currencyName(current.clearance.currency),lang)}`}</strong>
    </div>
    {billingOn&&<Link className="button-secondary b" href={`${screenPath("M19-S01")}?tab=folios&patientId=${f.patient.toLowerCase()}${current.clearance.accountId?`&accountId=${current.clearance.accountId}`:""}`}><Wallet size={14} aria-hidden="true"/>{t.openFolio}</Link>}
   </div>}
   {clearanceBlockedOutcome&&<PaymentWait lang={lang} code={clearanceBlockedOutcome.code} busy={busy} patientId={uuid.test(f.patient)?f.patient:null} transfer={current?.outcome==="TRANSFERRED_OUT"}
    onRetry={()=>{void run(clearanceBlockedOutcome.route,{}).then(ok=>{if(ok)void readOutcome(f.encounter);});}} onGoOn={g=>{void run(clearanceBlockedOutcome.route,{withoutPayment:g}).then(ok=>{if(ok)void readOutcome(f.encounter);});}}/>}
   <FormSection legend={t.propose} columns={2}>
    <Field label={t.outcome} lang={lang} required><select id="dp-out" value={f.outcome} onChange={e=>setF(s=>({...s,outcome:e.target.value as typeof OUTCOMES[number]}))}>{OUTCOMES.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    {f.outcome==="ABSCONDED"&&<><Field label={t.seen} lang={lang} required><DateInput id="dp-seen" type="datetime-local" value={f.seen} onChange={e=>setF(s=>({...s,seen:e.target.value}))}/></Field>
     <Field label={t.told} lang={lang} required><input id="dp-told" maxLength={200} value={f.told} onChange={e=>setF(s=>({...s,told:e.target.value}))}/></Field></>}
    {f.outcome==="TRANSFERRED_OUT"&&<Field label={t.destination} lang={lang} required><input id="dp-to" maxLength={200} value={f.destination} onChange={e=>setF(s=>({...s,destination:e.target.value}))}/></Field>}
    <Field label={t.reason} lang={lang} required wide><textarea id="dp-reason" rows={3} maxLength={500} value={f.reason} onChange={e=>setF(s=>({...s,reason:e.target.value}))}/></Field>
   </FormSection>
   <div className="cx-row"><button className="button" type="submit" disabled={busy||Boolean(proposeWhy)} aria-describedby={proposeWhy?"dp-propose-why":undefined}><Send aria-hidden="true"/>{t.propose}</button>
    <button className={act.secondary+" button"} type="button" disabled={busy||!current||current.status!=="PROPOSED"} onClick={()=>void settle("outcome-confirm")}><Check aria-hidden="true"/>{t.confirm}</button>
    <button className={act.secondary+" button"} type="button" disabled={busy||!current||current.status!=="PROPOSED"} onClick={()=>void settle("outcome-withdraw")}><Undo2 aria-hidden="true"/>{t.withdraw}</button></div>
   {proposeWhy&&<small id="dp-propose-why">{proposeWhy}</small>}
  </form>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void consent();}}>
   <FormSection legend={t.consentTitle} columns={2}>
    <Field label={t.consentDecision} lang={lang} required><select id="dp-dec" value={f.decision} onChange={e=>setF(s=>({...s,decision:e.target.value}))}>{(["GRANTED","REFUSED","WITHDRAWN"] as const).map(x=><option key={x} value={x}>{t[x]}</option>)}</select></Field>
    <Field label={t.consentBasis} lang={lang} required><select id="dp-basis" value={f.basis} onChange={e=>setF(s=>({...s,basis:e.target.value}))}>{(["PATIENT","LEGAL_REPRESENTATIVE"] as const).map(x=><option key={x} value={x}>{t[x]}</option>)}</select></Field>
    <Field label={t.evidence} lang={lang} required wide><input id="dp-ev" value={f.evidence} maxLength={200} spellCheck={false} autoComplete="off" onChange={e=>setF(s=>({...s,evidence:e.target.value}))}/></Field>
   </FormSection>
   {consentNow&&<p role="status">{consentNow}</p>}
   <div className="cx-row"><button className="button" type="submit" disabled={busy||Boolean(consentWhy)} aria-describedby={consentWhy?"dp-consent-why":undefined}><Save aria-hidden="true"/>{t.recordConsent}</button></div>
   {consentWhy&&<small id="dp-consent-why">{consentWhy}</small>}
  </form>
  </DetailPanel>
  {dialog}
 </div>;
}
