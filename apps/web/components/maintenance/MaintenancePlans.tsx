"use client";
/** Preventive maintenance plans, inside MaintenancePanel. Calls the operations service (/api/operations/proxy/M23/maintenance); the hospital chooses
 * whether the person who proposed a plan may approve it. */
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useRef,useState} from "react";
import {AlarmClock,CalendarPlus,Check,FilePlus,Play,RefreshCw,X} from "lucide-react";
import styles from "../../app/workforce/operations/operations.module.css";
import {useT} from "../OpsLang";
import {sendSave} from "../../lib/answer-lost";
import {useFacilityProfile} from "../../lib/facility-profile";
import {NEUTRAL_PROFILE} from "../../lib/facility-configuration/facility-settings";
import {readAgain} from "../../lib/facility-configuration/api";
import {useCapabilities} from "../ui/ActionButton";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useMaintenanceChoice} from "./hospital-choices";
import {operationsRefusalText} from "../../lib/operations/refusals.mjs";
import {intentKey} from "../../lib/operations/intent-call.mjs";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import actions from "../shared-pickers/actions.module.css";
import {PrintRows,word} from "./MaintenancePanel";

/**
 * PA-05 / PA-12, M23-S03: preventive maintenance plans. A plan or a new plan version is proposed, then decided by another person unless the hospital lets one person do both
 * (operations-core refuses the proposer: maker_checker_denied). The planner run and the overdue escalation are explicit, audited commands.
 * Nothing is scheduled without the hospital's configured time zone: without it the form says so and sends nothing.
 */
type Row=Record<string,unknown>;
/** A reading that did not come through is asked once more by itself. */
const read=(url:string)=>readAgain(async()=>{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});if([502,503,504].includes(r.status))throw r;return r;},()=>true).catch(e=>{if(e instanceof Response)return e;throw e;});
type Asset={id:string;recordType:string;fields:Record<string,unknown>};
const SERVICE_TYPES=["PREVENTIVE","CALIBRATION","PREVENTIVE_AND_CALIBRATION"] as const;
const RULES=["EXACT_DAY","NEXT_WEEKDAY"] as const;
const base="/api/operations/proxy/M23/maintenance/";
const TEXT={
 en:{title:"Maintenance plans",intro:"A plan, or a change to a plan, applies only after a different authorised person approves it. The interval may not exceed the approved interval policy of the asset's safety class.",
  introAlone:"A plan, or a change to a plan, applies only after it is approved; in this hospital the same person may do both. The interval may not exceed the approved interval policy of the asset's safety class.",
  propose:"Propose a plan",newVersion:"Propose a new version",asset:"Equipment",pickAsset:"Select the equipment",noAssets:"No equipment is registered.",type:"Service type",
  interval:"Service interval (days, 1 to 730)",calibration:"Calibration interval (days, 1 to 1095)",anchor:"First due date",time:"Time of day",rule:"If the date falls on a weekend",
  EXACT_DAY:"Keep the date",NEXT_WEEKDAY:"Move to the next weekday",send:"Send for approval",plans:"Plans",none:"No maintenance plan yet.",version:"Version",state:"Decision",
  proposedBy:"Proposed by",unknown:"Staff member (name not available)",approve:"Approve",reject:"Reject",ok:"Saved.",invalid:"Check the values against the bounds shown.",
  noZone:"The hospital time zone is not configured in the facility settings, so a plan cannot be scheduled. Ask the settings administrator to set it.",
  planner:"Planner",generate:"Generate due work now",escalate:"Escalate overdue work",plannerDone:"Planner run recorded: {g} occurrences created.",escalated:"Escalation recorded.",
  assetsUnread:"The equipment list could not be read. Press Refresh.",noPropose:"Your job reads the plans. Proposing one belongs to the person in charge of the equipment.",waits:"Waits for a person who may approve plans",
  refresh:"Refresh",cancel:"Cancel",days:"days",offline:"No answer from the service. Nothing is confirmed; try again."},
 fr:{title:"Plans de maintenance",intro:"Un plan, ou une modification de plan, ne s'applique qu'après l'approbation d'une autre personne autorisée. L'intervalle ne peut pas dépasser la politique approuvée pour la classe de sécurité de l'équipement.",
  introAlone:"Un plan, ou une modification de plan, ne s'applique qu'après son approbation ; dans cet hôpital, la même personne peut faire les deux. L'intervalle ne peut pas dépasser la politique approuvée pour la classe de sécurité de l'équipement.",
  propose:"Proposer un plan",newVersion:"Proposer une nouvelle version",asset:"Équipement",pickAsset:"Sélectionnez l'équipement",noAssets:"Aucun équipement n'est enregistré.",type:"Type d'intervention",
  interval:"Intervalle d'entretien (jours, 1 à 730)",calibration:"Intervalle d'étalonnage (jours, 1 à 1095)",anchor:"Première échéance",time:"Heure",rule:"Si la date tombe un week-end",
  EXACT_DAY:"Garder la date",NEXT_WEEKDAY:"Reporter au jour ouvré suivant",send:"Envoyer pour approbation",plans:"Plans",none:"Aucun plan de maintenance.",version:"Version",state:"Décision",
  proposedBy:"Proposé par",unknown:"Membre du personnel (nom indisponible)",approve:"Approuver",reject:"Rejeter",ok:"Enregistré.",invalid:"Vérifiez les valeurs selon les limites indiquées.",
  noZone:"Le fuseau horaire de l'hôpital n'est pas configuré dans les paramètres de l'établissement ; aucun plan ne peut être programmé. Demandez à l'administrateur des paramètres de le définir.",
  planner:"Planificateur",generate:"Générer maintenant les travaux échus",escalate:"Escalader les travaux en retard",plannerDone:"Exécution enregistrée : {g} échéances créées.",escalated:"Escalade enregistrée.",
  assetsUnread:"La liste des équipements n'a pas pu être lue. Appuyez sur Actualiser.",noPropose:"Votre fonction permet de lire les plans. En proposer un revient à la personne responsable des équipements.",waits:"Attend une personne qui peut approuver les plans",
  refresh:"Actualiser",cancel:"Annuler",days:"jours",offline:"Aucune réponse du service. Rien n'est confirmé ; réessayez."}
} as const;
const int=(v:string|undefined,lo:number,hi:number)=>v&&/^\d{1,4}$/.test(v)&&Number(v)>=lo&&Number(v)<=hi?Number(v):null;
const needsCalibration=(type:string)=>type!=="PREVENTIVE";

export function MaintenancePlans(){
 const {lang}=useT();const l=lang==="fr"?"fr":"en";const t=TEXT[l];
 const profile=useFacilityProfile();const zone=profile.timeZone||null;
 const directory=useStaffDirectory(),alone=useMaintenanceChoice("maintenance_plan_needs_second_person")===0;
 const [rows,setRows]=useState<Row[]|null>(null),[failure,setFailure]=useState<ReadFailure|null>(null);
 const [assets,setAssets]=useState<Asset[]|null>(null),[assetsUnread,setAssetsUnread]=useState(false);
 // Known not to hold the right: the form or button is left out and the page says who does it. The service checks every step.
 const may=useCapabilities("operations",["m23:pm_propose","m23:pm_approve","m23:pm_plan_run"]),mayPropose=may.can("m23:pm_propose")!==false,mayApprove=may.can("m23:pm_approve")!==false,mayRun=may.can("m23:pm_plan_run")!==false;
 const [form,setForm]=useState<Record<string,string>>({type:"PREVENTIVE",rule:"EXACT_DAY",time:"08:00"});
 const [versionOf,setVersionOf]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const intents=useRef(new Map<string,string>());
 const load=useCallback(async()=>{
  try{
   const r=await read(base+"plans?limit=100");
   if(!r.ok){setRows(null);setFailure({status:r.status,code:""});return;}
   setRows(await r.json() as Row[]);setFailure(null);
  }catch{setRows(null);setFailure({status:0,code:""});}
  try{
   const r=await read("/api/operations/proxy/M23/items");
   setAssets(r.ok?(await r.json() as Asset[]).filter(a=>a&&typeof a.id==="string"):null);setAssetsUnread(!r.ok);
  }catch{setAssets(null);setAssetsUnread(true);}
 },[]);
 useEffect(()=>{void load();},[load]);
 const assetName=(id:unknown)=>{const a=(assets??[]).find(x=>x.id===id);return a?String(a.fields?.title??a.fields?.name??word(a.recordType,l)):t.asset;};
 const person=(id:unknown)=>typeof id==="string"&&id?directory.find(id)?.displayName??t.unknown:t.unknown;
 /** One command id per intent; a retry of the same command reuses it, a success forgets it. */
 const send=async(path:string,body:Record<string,unknown>,done:string|((v:Row)=>string))=>{
  if(busy)return false;setBusy(true);setNotice("");setError("");
  const intent=intentKey(path,body);
  let commandId=intents.current.get(intent);
  if(!commandId){commandId=uuidV4();intents.current.set(intent,commandId);}
  try{
   // A lost answer is told as such (lib/answer-lost.ts), never as "Nothing was saved"; the kept command id makes the next press the same command.
   const r=await sendSave<Row>("operations",base+path,{body:{...body,commandId},key:commandId});
   if(r.ok){intents.current.delete(intent);setNotice(typeof done==="string"?done:done(r.data??{}));await load();return true;}
   setError(r.code==="offline"?t.offline:operationsRefusalText(r.code,l));return false;
  }
  finally{setBusy(false);}
 };
 const set=(k:string)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
 const submit=async()=>{
  if(!zone){setError(t.noZone);return;}
  const interval=int(form.interval,1,730),cal=needsCalibration(form.type)?int(form.calibration,1,1095):null;
  const assetId=versionOf?null:form.asset;
  if(interval===null||(needsCalibration(form.type)&&cal===null)||!/^\d{4}-\d{2}-\d{2}$/.test(form.anchor??"")||!/^\d{2}:\d{2}$/.test(form.time??"")||(!versionOf&&!assetId)){setError(t.invalid);return;}
  const body={serviceType:form.type,intervalDays:interval,calibrationIntervalDays:cal,timezone:zone,anchorDate:form.anchor,localTime:form.time,calendarRule:form.rule,...(assetId?{assetId}:{})};
  if(await send(versionOf?"plans/"+versionOf+"/versions":"plans",body,t.ok)){setVersionOf(null);setForm({type:"PREVENTIVE",rule:"EXACT_DAY",time:"08:00"});}
 };
 const assetList=(assets??[]).filter(a=>a.recordType==="ASSET"&&(a as Asset&{status?:string}).status!=="RETIRED");
 return <section className={styles.opsPanel} aria-labelledby="m23-plans-h">
  <div className={styles.opsHeader}><h3 id="m23-plans-h">{t.title}</h3><button type="button" className="button" disabled={busy} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   <PrintRows title={t.plans} lang={l} columns={[t.asset,t.type,t.version,t.anchor,t.state,t.proposedBy]}
    rows={(rows??[]).map(r=>[assetName(r.assetRef),word(r.serviceType,l)+" · "+String(r.intervalDays)+" "+t.days+(r.calibrationIntervalDays?" / "+String(r.calibrationIntervalDays)+" "+t.days:""),Number(r.version),String(r.anchorDate??"—")+" "+String(r.localTime??"").slice(0,5),word(r.decision,l),person(r.proposedBy)])}/></div>
  <p>{alone?t.introAlone:t.intro}</p>
  {/* While the hospital profile is still being read nothing is said to be missing. */}
  {!zone&&mayPropose&&profile!==NEUTRAL_PROFILE&&<p role="alert">{t.noZone}</p>}
  {!mayPropose?<p role="status">{t.noPropose}</p>:<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={l}/>
   <FormSection legend={versionOf?t.newVersion+" · "+assetName((rows??[]).find(r=>r.planId===versionOf)?.assetRef):t.propose} columns={2}>
    {!versionOf&&<Field label={t.asset} lang={l} required hint={assetsUnread?t.assetsUnread:assets&&assetList.length===0?t.noAssets:undefined}><select value={form.asset??""} disabled={busy||!assets} onChange={set("asset")}>
     <option value="">{t.pickAsset}</option>{assetList.map(a=><option key={a.id} value={a.id}>{assetName(a.id)}</option>)}</select></Field>}
    <Field label={t.type} lang={l} required><select value={form.type} disabled={busy} onChange={set("type")}>{SERVICE_TYPES.map(s=><option key={s} value={s}>{word(s,l)}</option>)}</select></Field>
    <Field label={t.interval} lang={l} required><input inputMode="numeric" maxLength={3} value={form.interval??""} disabled={busy} onChange={set("interval")}/></Field>
    {needsCalibration(form.type)&&<Field label={t.calibration} lang={l} required><input inputMode="numeric" maxLength={4} value={form.calibration??""} disabled={busy} onChange={set("calibration")}/></Field>}
    <Field label={t.anchor} lang={l} required><DateInput type="date" value={form.anchor??""} disabled={busy} onChange={set("anchor")}/></Field>
    <Field label={t.time} lang={l} required><DateInput type="time" value={form.time??""} disabled={busy} onChange={set("time")}/></Field>
    <Field label={t.rule} lang={l} required><select value={form.rule} disabled={busy} onChange={set("rule")}>{RULES.map(r=><option key={r} value={r}>{t[r]}</option>)}</select></Field>
   </FormSection>
   <FormError message={error}/>
   <div aria-live="polite">{notice&&<p role="status">{notice}</p>}</div>
   <FormActions primary={t.send} icon={<FilePlus aria-hidden="true"/>} busy={busy} disabled={!zone}
    secondary={versionOf?<button type="button" className={actions.secondary} onClick={()=>setVersionOf(null)}><X aria-hidden="true"/>{t.cancel}</button>:undefined}/>
  </form>}
  <h4>{t.plans}</h4>
  {rows===null?<UnreadList failure={failure} reading={!failure}/>:rows.length===0?<p>{t.none}</p>:
   <div className={styles.opsTableWrap} role="region" aria-label={t.plans}><table className={styles.opsTable}>
    <thead><tr><th scope="col">{t.asset}</th><th scope="col">{t.type}</th><th scope="col">{t.version}</th><th scope="col">{t.anchor}</th><th scope="col">{t.state}</th><th scope="col">{t.proposedBy}</th><th scope="col"><span className="visually-hidden">{t.approve}</span></th></tr></thead>
    <tbody>{rows.map(r=>{const id=String(r.planId),v=Number(r.version),pending=String(r.decision)==="PENDING";
     return <tr key={id}><td>{assetName(r.assetRef)}</td><td>{word(r.serviceType,l)} · {String(r.intervalDays)} {t.days}{r.calibrationIntervalDays?" / "+String(r.calibrationIntervalDays)+" "+t.days:""}</td><td>{v}</td>
      <td>{String(r.anchorDate??"—")} {String(r.localTime??"").slice(0,5)}</td>
      <td>{word(r.decision,l)}</td><td>{person(r.proposedBy)}</td>
      <td><div className="form-actions">{pending?!mayApprove?t.waits:<>
       <button type="button" className="button" disabled={busy} onClick={()=>void send("plans/"+id+"/versions/"+v+"/decision",{approve:true},t.ok)}><Check aria-hidden="true"/>{t.approve}</button>
       <button type="button" className={actions.secondary} disabled={busy} onClick={()=>void send("plans/"+id+"/versions/"+v+"/decision",{approve:false},t.ok)}><X aria-hidden="true"/>{t.reject}</button></>
       :mayPropose&&<button type="button" className={actions.secondary} disabled={busy} onClick={()=>{setVersionOf(id);setForm(f=>({...f,type:String(r.serviceType)}));}}><CalendarPlus aria-hidden="true"/>{t.newVersion}</button>}</div></td></tr>;})}</tbody>
   </table></div>}
  {mayRun&&<><h4>{t.planner}</h4>
  <div className="form-actions">
   <button type="button" className="button" disabled={busy} onClick={()=>void send("planner/generate",{},v=>t.plannerDone.replace("{g}",String(v.generated??0)))}><Play aria-hidden="true"/>{t.generate}</button>
   <button type="button" className={actions.secondary} disabled={busy} onClick={()=>void send("planner/escalate",{},t.escalated)}><AlarmClock aria-hidden="true"/>{t.escalate}</button>
  </div></>}
 </section>;
}
