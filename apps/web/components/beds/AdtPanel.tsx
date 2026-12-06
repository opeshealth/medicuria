"use client";
import {Check,RefreshCw,Save,Search,Send,Undo2} from "lucide-react";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import {RefusalState} from "../app-shell/RefusalState";
import {useCallback,useEffect,useState} from "react";
import {bff,uuid} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";
type Locale="en"|"fr";
type Ward={wardId:string;ward:string;name:string;bedsInService:number;bedsOutOfService:number;occupied:number;free:number;occupancyPercent:number;longestStayHours:number;averageStayHours:number};
type Census={asOf:string;wards:Ward[];facility:{bedsInService:number;occupied:number;free:number;occupancyPercent:number}};
type Throughput={facility:{admissions:number;discharged:number;deceased:number;transfersOut:number;releasedInError:number}};
type Los={facility:{encounters:number;meanHours?:number;medianHours?:number;minHours?:number;maxHours?:number}};
type Outcome={outcomeId:string;outcome:string;status:string;reason:string;proposedAt:string;confirmedAt:string|null};
const OUTCOMES=["DISCHARGED","LEFT_AGAINST_ADVICE","DECEASED","ADMISSION_CANCELLED"] as const;
const dict={
 en:{census:"Census and throughput",readAt:"Read from the placement ledger at",window:"Window (days)",refresh:"Refresh",ward:"Ward",inService:"In service",occupied:"Occupied",free:"Free",rate:"Occupancy %",longest:"Longest stay (h)",average:"Average stay (h)",
  facility:"Facility total",admissions:"Admissions",discharged:"Discharged",deceased:"Deceased",transfers:"Transfers out",inError:"Released in error",los:"Length of stay of closed encounters (hours)",
  encounters:"Encounters",mean:"Mean",median:"Median",min:"Min",max:"Max",none:"No closed encounter in the window.",
  note:"Counts come from the bed ledger of your facility only. No patient identifiers are shown.",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these figures.",unavailable:"ADT service unavailable.",
  disposition:"Outcome and admission consent",encounterId:"Encounter ID",patientId:"Patient ID",outcome:"Outcome",reason:"Reason (3 to 500 characters)",propose:"Propose outcome",
  lookup:"Show outcome",confirm:"Confirm outcome",withdraw:"Withdraw proposal",
  makerChecker:"An outcome is proposed by one person and confirmed by a different person; a death needs its own confirmation right. Confirmation ends the bed stay.",
  consentDecision:"Consent decision",consentBasis:"Consent basis",evidence:"Consent record reference",recordConsent:"Record consent evidence",
  denied:"Action refused: ",success:"The server accepted the action.",invalid:"Check the entered values.",current:"Current outcome",noOutcome:"No outcome recorded for this encounter."},
 fr:{census:"Recensement et débit",readAt:"Lu dans le registre des placements à",window:"Fenêtre (jours)",refresh:"Actualiser",ward:"Service",inService:"En service",occupied:"Occupés",free:"Libres",rate:"Occupation %",longest:"Séjour le plus long (h)",average:"Séjour moyen (h)",
  facility:"Total de l'établissement",admissions:"Admissions",discharged:"Sorties",deceased:"Décès",transfers:"Transferts sortants",inError:"Libérés par erreur",los:"Durée de séjour des séjours clos (heures)",
  encounters:"Séjours",mean:"Moyenne",median:"Médiane",min:"Min",max:"Max",none:"Aucun séjour clos dans la fenêtre.",
  note:"Les chiffres proviennent uniquement du registre des lits de votre établissement. Aucun identifiant de patient n'est affiché.",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas de voir ces chiffres.",unavailable:"Service ADT indisponible.",
  disposition:"Issue du séjour et consentement à l'admission",encounterId:"Identifiant du séjour",patientId:"Identifiant du patient",outcome:"Issue",reason:"Motif (3 à 500 caractères)",propose:"Proposer l'issue",
  lookup:"Afficher l'issue",confirm:"Confirmer l'issue",withdraw:"Retirer la proposition",
  makerChecker:"Une issue est proposée par une personne et confirmée par une autre ; un décès exige un droit de confirmation distinct. La confirmation met fin au séjour en lit.",
  consentDecision:"Décision de consentement",consentBasis:"Fondement du consentement",evidence:"Référence du dossier de consentement",recordConsent:"Enregistrer la preuve de consentement",
  denied:"Action refusée : ",success:"Action acceptée par le serveur.",invalid:"Vérifiez les valeurs saisies.",current:"Issue actuelle",noOutcome:"Aucune issue enregistrée pour ce séjour."}
} as const;
function Field({label,value,onChange,id}:{label:string;value:string;onChange:(v:string)=>void;id:string}){
 return <label className={styles.field} htmlFor={id}>{label}<input id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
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
  setNotice(serverMessage(f.error,lang));setState(f.status===401?"signin":f.status===403?"forbidden":"error");
 },[days]);
 useEffect(()=>{void load();},[load]);
 return <div className={styles.panel}>
  <div className={styles.head}><h2>{t.census}</h2>
   <label className={styles.field} htmlFor="adt-days">{t.window}<select id="adt-days" value={days} onChange={e=>setDays(e.target.value)}><option>1</option><option>7</option><option>30</option><option>90</option></select></label>
   <button className={act.secondary+" button"} type="button" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  <p className={styles.warning} role="note">{t.note}</p>
  {state==="loading"&&<p role="status">Loading / Chargement</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&census&&th&&los&&<div aria-live="polite">
   <p role="status">{t.readAt} {showTime(census.asOf,{seconds:true})}</p>
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.ward}</th><th>{t.inService}</th><th>{t.occupied}</th><th>{t.free}</th><th>{t.rate}</th><th>{t.longest}</th><th>{t.average}</th></tr></thead>
    <tbody>{census.wards.map(w=><tr key={w.wardId}><td>{w.ward}</td><td>{w.bedsInService}</td><td>{w.occupied}</td><td>{w.free}</td><td>{w.occupancyPercent}</td><td>{w.longestStayHours}</td><td>{w.averageStayHours}</td></tr>)}
     <tr><th scope="row">{t.facility}</th><td>{census.facility.bedsInService}</td><td>{census.facility.occupied}</td><td>{census.facility.free}</td><td>{census.facility.occupancyPercent}</td><td colSpan={2}/></tr></tbody></table></div>
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.admissions}</th><th>{t.discharged}</th><th>{t.deceased}</th><th>{t.transfers}</th><th>{t.inError}</th></tr></thead>
    <tbody><tr><td>{th.facility.admissions}</td><td>{th.facility.discharged}</td><td>{th.facility.deceased}</td><td>{th.facility.transfersOut}</td><td>{th.facility.releasedInError}</td></tr></tbody></table></div>
   <h3>{t.los}</h3>
   {!los.facility.encounters?<p role="status">{t.none}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.encounters}</th><th>{t.mean}</th><th>{t.median}</th><th>{t.min}</th><th>{t.max}</th></tr></thead>
    <tbody><tr><td>{los.facility.encounters}</td><td>{n(los.facility.meanHours)}</td><td>{n(los.facility.medianHours)}</td><td>{n(los.facility.minHours)}</td><td>{n(los.facility.maxHours)}</td></tr></tbody></table></div>}
  </div>}
 </div>;
}

/** Outcome (discharged / left against advice / deceased / admission cancelled) and admission-consent evidence (M04-S05). Maker-checker is enforced by the server. */
export function DispositionPanel({lang}:{lang:Locale}){
 const t=dict[lang];
 const [f,setF]=useState({encounter:"",patient:"",outcome:"DISCHARGED" as typeof OUTCOMES[number],reason:"",decision:"GRANTED",basis:"PATIENT",evidence:""});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[current,setCurrent]=useState<Outcome|null>(null);
 const run=async(route:string,body:object)=>{
  if(busy)return false;setBusy(true);setNotice("");
  try{
   const r=await bff<Record<string,unknown>>("beds","POST",route,{body});
   if(!r.ok){setNotice(t.denied+serverMessage(r.error,lang));return false;}
   setNotice(t.success);return true;
  }finally{setBusy(false);}
 };
 const lookup=async()=>{
  if(!uuid.test(f.encounter)){setNotice(t.invalid);return;}
  const r=await bff<Outcome>("beds","GET","outcome/"+f.encounter.toLowerCase());
  if(r.ok){setCurrent(r.data);setNotice("");}else{setCurrent(null);setNotice(r.status===404?t.noOutcome:t.denied+serverMessage(r.error,lang));}
 };
 const propose=async()=>{
  if(!uuid.test(f.encounter)||!uuid.test(f.patient)||f.reason.trim().length<3){setNotice(t.invalid);return;}
  if(await run("outcome/"+f.encounter.toLowerCase(),{commandId:crypto.randomUUID(),patientId:f.patient.toLowerCase(),outcome:f.outcome,reason:f.reason.trim()}))await lookup();
 };
 const settle=async(kind:"outcome-confirm"|"outcome-withdraw")=>{
  if(!current){setNotice(t.invalid);return;}
  if(await run(kind+"/"+current.outcomeId,kind==="outcome-confirm"?{commandId:crypto.randomUUID()}:{}))await lookup();
 };
 const consent=async()=>{
  if(!uuid.test(f.encounter)||!uuid.test(f.patient)||f.evidence.trim().length<3){setNotice(t.invalid);return;}
  await run("consent/"+f.encounter.toLowerCase(),{commandId:crypto.randomUUID(),patientId:f.patient.toLowerCase(),decision:f.decision,basis:f.basis,evidenceRef:f.evidence.trim()});
 };
 return <div className={styles.panel}><h2>{t.disposition}</h2>
  <p className={styles.warning} role="note">{t.makerChecker}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  <div className={styles.grid}>
   <EncounterPicker id="dp-enc" lang={lang} patient={f.patient} value={f.encounter} onChange={v=>setF(s=>({...s,encounter:v}))}/>
   <PatientPicker id="dp-pat" lang={lang} value={f.patient} onChange={v=>setF(s=>({...s,patient:v,encounter:""}))}/>
   <label className={styles.field} htmlFor="dp-out">{t.outcome}<select id="dp-out" value={f.outcome} onChange={e=>setF(s=>({...s,outcome:e.target.value as typeof OUTCOMES[number]}))}>{OUTCOMES.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label>
   <Field id="dp-reason" label={t.reason} value={f.reason} onChange={v=>setF(s=>({...s,reason:v}))}/></div>
  <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void propose()}><Send aria-hidden="true"/>{t.propose}</button><button className={act.secondary+" button"} type="button" disabled={busy} onClick={()=>void lookup()}><Search aria-hidden="true"/>{t.lookup}</button>
   <button className="button" type="button" disabled={busy||!current||current.status!=="PROPOSED"} onClick={()=>void settle("outcome-confirm")}><Check aria-hidden="true"/>{t.confirm}</button>
   <button className={act.secondary+" button"} type="button" disabled={busy||!current||current.status!=="PROPOSED"} onClick={()=>void settle("outcome-withdraw")}><Undo2 aria-hidden="true"/>{t.withdraw}</button></div>
  {current&&<p role="status">{t.current}: <strong>{stateLabel(current.outcome,lang)}</strong> — {stateLabel(current.status,lang)}</p>}
  <div className={styles.grid}>
   <label className={styles.field} htmlFor="dp-dec">{t.consentDecision}<select id="dp-dec" value={f.decision} onChange={e=>setF(s=>({...s,decision:e.target.value}))}><option>GRANTED</option><option>REFUSED</option><option>WITHDRAWN</option></select></label>
   <label className={styles.field} htmlFor="dp-basis">{t.consentBasis}<select id="dp-basis" value={f.basis} onChange={e=>setF(s=>({...s,basis:e.target.value}))}><option>PATIENT</option><option>LEGAL_REPRESENTATIVE</option></select></label>
   <Field id="dp-ev" label={t.evidence} value={f.evidence} onChange={v=>setF(s=>({...s,evidence:v}))}/></div>
  <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void consent()}><Save aria-hidden="true"/>{t.recordConsent}</button></div>
 </div>;
}
