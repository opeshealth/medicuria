"use client";
/** Equipment pages for one asset (module M23), opened by the operations workbench: details, maintenance work, return to service or retirement. Calls
 * the operations service through its proxy. */
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {serverMessage,unlessLost} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import {Archive,Gauge,PackagePlus,ReceiptText as Receipt,FileText,Power,RotateCcw,ShieldAlert,ShieldCheck,ClipboardCheck,Send,Unlock,type LucideIcon} from "lucide-react";
import styles from "../../app/workforce/operations/operations.module.css";
import {codeLabel,langOf,useLabels,useT,type TFn} from "../OpsLang";
import type {Key} from "../../lib/ops-lang/i18n";
import {useFacilityCodes} from "../../lib/settings/use-facility-codes";
import {facilityInputToIso,FacilityDateTimeInput,Field as KitField,InFrontDialog,RequiredNote} from "../dashboards/kit";
import {useIntentCall} from "../../lib/operations/use-intent-call";

/**
 * Dedicated EN/FR detail screens for the EXISTING canonical screens M23-S02 (asset detail and commissioning),
 * M23-S04 (maintenance execution) and M23-S05 (return to service or retirement). Mounted by OperationsWorkbench
 * for the selected record only; no route is added. Every control calls an endpoint that is already allow-listed in
 * the operations proxy (M21..M37 slots) or the item transition endpoint; data the API does not carry (supplier, warranty,
 * installation date) is shown as explicitly absent, never invented. Approvals, evidence checks and maker-checker are enforced
 * server-side; this component only submits the caller's own input and renders the server verdict.
 */
export type M23Item={id:string;status:string;version:number;recordType:string;fields:Record<string,string|number>};
export type M23Step={action:string;to:string;makerChecker:boolean;evidence:string};
type Call=<T>(path:string,init?:{method?:"POST";body?:unknown})=>Promise<T>;
type Row=Record<string,string|number|boolean|null>;
type Props={screenId:string;item:M23Item;steps:M23Step[];call:Call;onChanged:()=>void};
type Phase="loading"|"ready"|"denied"|"unavailable";

const T_K:Record<string,Key>={
 absent:"asset.notRecordedInThisSystem",
 none:"asset.none",loading:"asset.loading",
 denied:"asset.youDoNotHavePermission",
 unavailable:"asset.dataTemporarilyUnavailable",
 wrongType:"asset.selectARecordOfThe",
 noStep:"asset.noDecisionIsAvailableFor",
 independent:"asset.independentReviewerRequiredTheApprover",
 supplierNote:"asset.supplierNote",
 evidence:"asset.evidenceReferencesAreCheckedBy"
};
const HOLD_KINDS=["SAFETY_RECALL","OUT_OF_SERVICE_HOLD"];
const HOLD_REASONS=["MANUFACTURER_RECALL","REGULATOR_NOTICE","INTERNAL_SAFETY_CONCERN","FAILED_SAFETY_TEST","SUSPECTED_FAULT"];
const DISPOSAL=["SCRAP","RECYCLE","DONATE","RETURN_TO_SUPPLIER","TRANSFER"];
const SERVICE_KINDS=["SUPPLIER_REPORT","ENGINEER_CERTIFICATE","MANUFACTURER_BULLETIN"];
const base="M23/maintenance/";
/** Wording added after the shared dictionary; a stored identifier is never shown to staff. */
const EXTRA={
 en:{unnamed:"Recorded (name not available)",moreHolds:"Only the 100 newest active holds were read. This asset may have older holds that are not listed.",
  noVerified:"No independently verified work order for this asset yet.",ordersFailed:"Work orders could not be read. This does not mean there are none.",thisOrder:"This work order",stores:"Request to the stores",currencyHint:"Three letters, for example the hospital currency."},
 fr:{unnamed:"Enregistré (nom non disponible)",moreHolds:"Seules les 100 retenues actives les plus récentes ont été lues. Cet équipement peut avoir des retenues plus anciennes non affichées.",
  noVerified:"Aucun ordre de travail vérifié de manière indépendante pour cet équipement.",ordersFailed:"Les ordres de travail n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a aucun.",thisOrder:"Cet ordre de travail",stores:"Demande au magasin",currencyHint:"Trois lettres, par exemple la devise de l’hôpital."},
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function show(v:unknown){return v===null||v===undefined||v===""?"—":String(v);}
/** Plain function: it is called inside list rendering, so it must never use hooks. */
export function stamp(v:unknown){
 if(typeof v!=="string")return "—";
 const d=new Date(v);
 return Number.isNaN(d.getTime())?"—":showTime(d,{utc:true});
}
export function failure(e:unknown,t:TFn){
 if(!(e instanceof Error))return t("asset.requestFailed");
 const bad=/^invalid_date_(.+)$/.exec(e.message);
 if(bad)return t("asset.invalidDate",{field:bad[1]});
 return serverMessage(e.message,langOf(t));
}
/** Trimmed non-empty values only; instants are normalised to UTC ISO so the server never parses a local string. */
export function compact(values:Record<string,string>,instants:string[]=[]){
 const out:Record<string,string>={};
 for(const [k,raw] of Object.entries(values)){
  const v=(raw||"").trim();if(!v)continue;
  if(instants.includes(k)){const d=new Date(facilityInputToIso(v));if(Number.isNaN(d.getTime()))throw new Error("invalid_date_"+k);out[k]=d.toISOString();}
  else out[k]=v;
 }
 return out;
}

function useRead<R>(call:Call,path:string|null,tick:number){
 const [phase,setPhase]=useState<Phase>("loading");
 const [data,setData]=useState<R|null>(null);
 useEffect(()=>{
  if(!path){setPhase("ready");setData(null);return;}
  let current=true;setPhase("loading");
  call<R>(path).then(v=>{if(current){setData(v);setPhase("ready");}})
   .catch(e=>{if(current){setData(null);const s=(e as {status?:number}).status;setPhase(s===401||s===403?"denied":"unavailable");}});
  return ()=>{current=false;};
 },[call,path,tick]);
 return {phase,data};
}
function Gate({phase}:{phase:Phase}){
 const {t}=useT();const T=useLabels(T_K);
 if(phase==="loading")return <p role="status">{T.loading}</p>;
 if(phase==="denied")return <p role="alert">{T.denied}</p>;
 if(phase==="unavailable")return <p role="alert">{T.unavailable}</p>;
 return null;
}
/** action: the button that adds to this section's list. It stands in the section head, right of the title, never under the list. */
function Section({id,title,action,children}:{id:string;title:string;action?:ReactNode;children:ReactNode}){
 return <section className={styles.opsPanel} aria-labelledby={id}>{action?<div className={styles.opsHeader}><div><h4 id={id}>{title}</h4></div>{action}</div>:<h4 id={id}>{title}</h4>}{children}</section>;
}
type Choice=string|{code:string;label:string};
const SETTINGS="/api/operations/proxy/M23/facility-settings";
function Field({id,label,value,onChange,type="text",options,required,hint}:{id:string;label:string;value:string;onChange:(v:string)=>void;
 type?:string;options?:Choice[];required?:boolean;hint?:string}){
 const {t,lang}=useT();
 return <KitField label={label} lang={lang} required={required} hint={hint} wide={type==="textarea"}>
  {options?<select id={id} value={value} onChange={e=>onChange(e.target.value)} required={required}>
   <option value="">—</option>{options.map(o=>typeof o==="string"?<option key={o} value={o}>{codeLabel(t,o)}</option>:<option key={o.code} value={o.code}>{o.label}</option>)}</select>:
   type==="datetime-local"?<FacilityDateTimeInput id={id} lang={lang} required={required} value={value} onChange={onChange}/>:
   type==="textarea"?<textarea id={id} rows={4} value={value} onChange={e=>onChange(e.target.value.replace(/[\r\n\t]+/g," "))} maxLength={2048} required={required}/>:
   <DateInput id={id} type={type} value={value} onChange={e=>onChange(e.target.value)} maxLength={160} autoComplete="off" required={required}/>}
 </KitField>;
}
function Dl({rows}:{rows:[string,unknown][]}){
 return <dl className={styles.opsDetails}>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{show(v)}</dd></div>)}</dl>;
}

/** Runs a mutating call, shows the server verdict in a live region, then refreshes. */
function useAction(onDone:()=>void){
 const {t}=useT();
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const run=useCallback(async(op:()=>Promise<unknown>,ok:string)=>{
  setBusy(true);setNotice("");
  try{await op();setNotice(ok);onDone();}
  catch(e){setNotice(unlessLost((e as Error)?.message,langOf(t),t("asset.notCompleted",{detail:failure(e,t)})));}
  finally{setBusy(false);}
 },[onDone,t]);
 return {busy,notice,run};
}
function Live({notice}:{notice:string}){return <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>;}

type Spec={key:string;label:string;options?:Choice[];type?:string;optional?:boolean;hint?:string};
/** One lifecycle decision wired to the item transition endpoint. Renders nothing actionable when the server offers no such step. */
function Decision({item,steps,action,icon:Icon,label,specs,defaults,call:rawCall,onChanged}:{item:M23Item;steps:M23Step[];action:string;icon:LucideIcon;label:string;specs:Spec[];
 defaults?:Record<string,string>;call:Call;onChanged:()=>void}){
 const call=useIntentCall(rawCall);
 const {t}=useT();const T=useLabels(T_K);
 const step=steps.find(s=>s.action===action);
 const [v,setV]=useState<Record<string,string>>({});
 const {busy,notice,run}=useAction(onChanged);
 const val=(k:string)=>v[k]!==undefined?v[k]:(defaults?.[k]||"");
 if(!step)return <p className={styles.caption}><strong>{label}</strong>{t("asset.colon")}{T.noStep}</p>;
 const ready=specs.every(s=>s.optional||val(s.key).trim());
 return <form className="form-stack" noValidate aria-label={label} onSubmit={e=>{e.preventDefault();
  run(async()=>{
   const fields=compact(Object.fromEntries(specs.map(s=>[s.key,val(s.key)])));
   await call("M23/items/"+item.id+"/transitions",{method:"POST",body:{action,expectedVersion:item.version,commandId:uuidV4(),fields}});
  },t("asset.decisionRecorded",{label}));}}>
  <div className={styles.opsFields}>{specs.map(s=><Field key={s.key} id={"m23d-"+action+"-"+s.key} label={s.label} value={val(s.key)}
   onChange={x=>setV(o=>({...o,[s.key]:x}))} options={s.options} type={s.type} hint={s.hint} required={!s.optional}/>)}</div>
  <p className={styles.caption}>{"→ "+codeLabel(t,step.to)}{step.makerChecker?" · "+T.independent:""}{step.evidence?" · "+T.evidence:""}</p>
  <button type="submit" className={"button "+styles.opsPrimary} disabled={busy||!ready}><Icon aria-hidden="true"/>{busy?"…":label}</button>
  <Live notice={notice}/>
 </form>;
}

type HoldsResult=Row[];
/** Holds that keep an asset out of use: place one, or release it. Commands keep one id per intent (useIntentCall). */
function Holds({assetId,call:rawCall,onChanged}:{assetId:string;call:Call;onChanged:()=>void}){
 const call=useIntentCall(rawCall);
 const {lang,t}=useT();const x=EXTRA[lang==="fr"?"fr":"en"];
 const holdReasons=useFacilityCodes(SETTINGS,"hold_reasons",HOLD_REASONS,lang,c=>codeLabel(t,c));
 const [tick,setTick]=useState(0);
 const bump=useCallback(()=>{setTick(n=>n+1);onChanged();},[onChanged]);
 const {phase,data}=useRead<HoldsResult>(call,base+"holds?activeOnly=true&limit=100",tick);
 const mine=(data||[]).filter(h=>h.assetRef===assetId);
 const [place,setPlace]=useState({kind:"",reasonCode:"",noticeRef:""});
 const [rel,setRel]=useState<Record<string,string>>({});
 const placing=useAction(bump);const releasing=useAction(bump);
 /** The form that places a hold, open in front of the list. */
 const [placeOpen,setPlaceOpen]=useState(false);
 return <Section id="m23d-holds" title={t("asset.safetyStatusAndRestrictions")}
  action={<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>setPlaceOpen(true)}><ShieldAlert aria-hidden="true"/>{t("asset.placeSafetyHold")}</button>}>
  <Gate phase={phase}/>
  {phase==="ready"&&(data||[]).length>=100&&<p role="alert">{x.moreHolds}</p>}
  {phase==="ready"&&(mine.length===0?<p>{t("asset.noActiveSafetyHold")}</p>:
   <ul>{mine.map(h=>{const id=String(h.holdId);return <li key={id}>
    <strong>{codeLabel(t,show(h.kind))}</strong> · {codeLabel(t,show(h.reasonCode))} · {show(h.noticeRef)} · {stamp(h.placedAt)}
    <form className="form-stack" noValidate aria-label={t("asset.releaseHoldAria",{id:show(h.noticeRef)})} onSubmit={e=>{e.preventDefault();releasing.run(async()=>{
      await call(base+"holds/"+id+"/release",{method:"POST",body:{releaseRef:(rel[id]||"").trim(),commandId:uuidV4()}});
     },t("asset.holdReleased"));}}>
     <Field id={"m23d-rel-"+id} label={t("asset.releaseReference")} value={rel[id]||""} onChange={x=>setRel(o=>({...o,[id]:x}))} required/>
     <button type="submit" className="button" disabled={releasing.busy||!(rel[id]||"").trim()}><Unlock aria-hidden="true"/>{t("asset.releaseHold")}</button>
    </form></li>;})}</ul>)}
  <Live notice={releasing.notice}/>
  <Live notice={placeOpen?"":placing.notice}/>
  <InFrontDialog open={placeOpen} onClose={()=>setPlaceOpen(false)} title={t("asset.placeSafetyHold")} icon={ShieldAlert} lang={lang==="fr"?"fr":"en"} busy={placing.busy}>
  <form className="form-stack" noValidate aria-label={t("asset.placeHoldAria")} onSubmit={e=>{e.preventDefault();placing.run(async()=>{
    await call(base+"assets/"+assetId+"/holds",{method:"POST",body:{...place,noticeRef:place.noticeRef.trim(),commandId:uuidV4()}});
    setPlace({kind:"",reasonCode:"",noticeRef:""});setPlaceOpen(false);
   },t("asset.holdPlaced"));}}>
   <div className={styles.opsFields}>
    <Field id="m23d-hold-kind" label={t("asset.holdKind")} value={place.kind} onChange={x=>setPlace(o=>({...o,kind:x}))} options={HOLD_KINDS} required/>
    <Field id="m23d-hold-reason" label={t("asset.reason")} value={place.reasonCode} onChange={x=>setPlace(o=>({...o,reasonCode:x}))} options={holdReasons} required/>
    <Field id="m23d-hold-notice" label={t("asset.noticeReferenceUnverifiedPointer")} value={place.noticeRef} onChange={x=>setPlace(o=>({...o,noticeRef:x}))} required/>
   </div>
   <p className={styles.caption}>{t("asset.aHoldBlocksActivationAnd")}</p>
   <button type="submit" className="button-primary" disabled={placing.busy||!place.kind||!place.reasonCode||!place.noticeRef.trim()}><ShieldAlert aria-hidden="true"/>{t("asset.placeSafetyHold")}</button>
   <Live notice={placeOpen?placing.notice:""}/>
  </form>
  </InFrontDialog>
  <p className={styles.caption}>{t("asset.aHoldBlocksActivationAnd")}</p>
 </Section>;
}
type History={events?:Row[];occurrences?:Row[];calibrations?:Row[]};
function AssetHistory({assetId,call,tick}:{assetId:string;call:Call;tick:number}){
 const {t}=useT();const T=useLabels(T_K);
 const {phase,data}=useRead<History>(call,base+"assets/"+assetId+"/history?limit=20",tick);
 const ev=data?.events||[];const cal=data?.calibrations||[];
 return <Section id="m23d-history" title={t("asset.lifecycleHistoryAndCalibrations")}>
  <Gate phase={phase}/>
  {phase==="ready"&&<>
   <h5>{t("asset.calibrations")}</h5>
   {cal.length===0?<p>{T.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label={t("asset.calibrations")}><table className={styles.opsTable}>
    <thead><tr><th scope="col">{t("asset.performed")}</th><th scope="col">{t("asset.nextDue")}</th></tr></thead>
    <tbody>{cal.map(c=><tr key={show(c.calibrationId)}><td>{stamp(c.performedAt)}</td><td>{stamp(c.nextDueAt)}</td></tr>)}</tbody></table></div>}
   <h5>{t("asset.auditEvents")}</h5>
   {ev.length===0?<p>{T.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label={t("asset.auditEvents")}><table className={styles.opsTable}>
    <thead><tr><th scope="col">{t("asset.when")}</th><th scope="col">{t("asset.action")}</th><th scope="col">{t("asset.from")}</th><th scope="col">{t("asset.to")}</th></tr></thead>
    <tbody>{ev.map((e,i)=><tr key={i}><td>{stamp(e.occurredAt)}</td><td>{codeLabel(t,show(e.action))}</td><td>{codeLabel(t,show(e.fromStatus))}</td><td>{codeLabel(t,show(e.toStatus))}</td></tr>)}</tbody></table></div>}
  </>}
 </Section>;
}

function Wrong(){
 const {t}=useT();const T=useLabels(T_K);return <p role="status">{T.wrongType}</p>;}

export function AssetCommissioning({item,steps,call,onChanged}:Omit<Props,"screenId">){
 const {lang,t}=useT();const T=useLabels(T_K);
 if(item.recordType!=="ASSET")return <Wrong/>;
 const f=item.fields;
 return <section className={styles.opsPanel} aria-labelledby="m23-s02-h">
  <h3 id="m23-s02-h">{t("asset.assetDetailAndCommissioning")}</h3>
  <RequiredNote lang={lang}/>
  <Section id="m23d-identity" title={t("asset.identityAndInstallation")}>
   <Dl rows={[[t("asset.status"),codeLabel(t,item.status)],[t("asset.serial"),f.serial],[t("asset.manufacturer"),f.manufacturer],
    [t("asset.model"),f.model],[t("asset.location"),f.locationRef],[t("asset.safetyClass"),f.safetyClass]]}/>
   <Dl rows={[[t("asset.supplier"),f.supplierName],[t("asset.installationDate"),f.installedOn],[t("asset.warrantyExpiry"),f.warrantyExpiresOn]]}/>
   <p className={styles.caption}>{t("asset.absentFields",{absent:T.absent})}</p>
   <p className={styles.caption}>{T.supplierNote}</p>
  </Section>
  <Section id="m23d-evidence" title={t("asset.commissioningEvidence")}>
   <Dl rows={[[t("asset.independentInspectionReference"),f.inspectionRef]]}/>
   <p className={styles.caption}>{T.evidence}</p>
  </Section>
  <Holds assetId={item.id} call={call} onChanged={onChanged}/>
  <AssetHistory assetId={item.id} call={call} tick={item.version}/>
  <Section id="m23d-decision" title={t("asset.recordCommissioningDecision")}>
   <Decision item={item} steps={steps} action="COMMISSION" icon={ClipboardCheck} label={t("asset.commissionAsset")} call={call} onChanged={onChanged}
    specs={[{key:"serial",label:t("asset.serial")},{key:"locationRef",label:t("asset.location")},{key:"inspectionRef",label:t("asset.inspectionReference")},
     {key:"supplierName",label:t("asset.supplierOptional"),optional:true},
     {key:"installedOn",label:t("asset.installationDateOptional"),type:"date",optional:true},
     {key:"warrantyExpiresOn",label:t("asset.warrantyExpiryOptional"),type:"date",optional:true}]}
    defaults={{serial:String(f.serial||""),locationRef:String(f.locationRef||""),inspectionRef:String(f.inspectionRef||""),supplierName:String(f.supplierName||""),installedOn:String(f.installedOn||""),warrantyExpiresOn:String(f.warrantyExpiresOn||"")}}/>
   <Decision item={item} steps={steps} action="ACTIVATE" icon={Power} label={t("asset.activateAsset")} specs={[]} call={call} onChanged={onChanged}/>
  </Section>
 </section>;
}

type Parts=Row[];
export function MaintenanceExecution({item,steps,call:rawCall,onChanged}:Omit<Props,"screenId">){
 const call=useIntentCall(rawCall);
 const {lang,t}=useT();const T=useLabels(T_K);
 const serviceKinds=useFacilityCodes(SETTINGS,"service_document_kinds",SERVICE_KINDS,lang,c=>codeLabel(t,c));
 const [tick,setTick]=useState(0);
 const bump=useCallback(()=>{setTick(n=>n+1);onChanged();},[onChanged]);
 const isWo=item.recordType==="WORK_ORDER";
 const parts=useRead<Parts>(call,isWo?base+"work-orders/"+item.id+"/parts?limit=100":null,tick);
 const [p,setP]=useState({partRef:"",lotRef:"",quantity:"",unit:"",stockMovementRef:""});
 const [c,setC]=useState({amountMinor:"",currency:"",costCentreRef:"",noteRef:""});
 const [s,setS]=useState({kind:"",externalRef:"",issuerName:""});
 const [k,setK]=useState({performedAt:"",nextDueAt:"",evidenceRef:""});
 const pa=useAction(bump),ca=useAction(bump),sa=useAction(bump),ka=useAction(bump);
 /** The form that records a part, open in front of the list of parts. */
 const [partOpen,setPartOpen]=useState(false);
 const x=EXTRA[lang==="fr"?"fr":"en"];
 const linked=String(item.fields.assetRef||"");
 const assetRead=useRead<M23Item>(call,isWo&&UUID.test(linked)?"M23/items/"+linked:null,tick);
 const hospitalCurrency=useFacilityProfile().values.defaultCurrency||"";
 useEffect(()=>{if(hospitalCurrency)setC(o=>o.currency?o:{...o,currency:hospitalCurrency});},[hospitalCurrency]);
 if(!isWo)return <Wrong/>;
 const f=item.fields;const assetRef=String(f.assetRef||"");
 const qty=Number(p.quantity);const amount=Number(c.amountMinor);
 return <section className={styles.opsPanel} aria-labelledby="m23-s04-h">
  <h3 id="m23-s04-h">{t("asset.maintenanceExecution")}</h3>
  <RequiredNote lang={lang}/>
  <Section id="m23x-order" title={t("asset.workOrder")}>
   <Dl rows={[[t("asset.status"),codeLabel(t,item.status)],[t("asset.asset"),UUID.test(assetRef)?assetRead.data?.fields?.title??(assetRead.phase==="loading"?T.loading:assetRead.phase==="ready"?x.unnamed:T.unavailable):f.assetRef],[t("asset.technician"),UUID.test(String(f.technicianRef||""))?x.unnamed:f.technicianRef],[t("asset.severity"),f.severity],
    [t("asset.due"),stamp(f.dueAt)],[t("asset.findingsAndWork"),f.description]]}/>
  </Section>
  <Section id="m23x-parts" title={t("asset.partsUsed")}
   action={<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>setPartOpen(true)}><PackagePlus aria-hidden="true"/>{t("asset.recordPart")}</button>}>
   <Gate phase={parts.phase}/>
   {parts.phase==="ready"&&((parts.data||[]).length===0?<p>{T.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label={t("asset.partsUsed")}><table className={styles.opsTable}>
    <thead><tr><th scope="col">{t("asset.part")}</th><th scope="col">{t("asset.lot")}</th><th scope="col">{t("asset.qty")}</th><th scope="col">{t("asset.unit")}</th><th scope="col">{t("asset.recorded")}</th><th scope="col">{x.stores}</th></tr></thead>
    <tbody>{(parts.data||[]).map(r=><tr key={show(r.usageId)}><td>{show(r.partRef)}</td><td>{show(r.lotRef)}</td><td>{show(r.quantity)}</td><td>{show(r.unit)}</td><td>{stamp(r.recordedAt)}</td><td>{r.requestNo?show(r.requestNo)+" · "+codeLabel(t,String(r.requestStatus||"")):"—"}</td></tr>)}</tbody></table></div>)}
   <Live notice={partOpen?"":pa.notice}/>
   <InFrontDialog open={partOpen} onClose={()=>setPartOpen(false)} title={t("asset.recordPart")} icon={PackagePlus} lang={lang==="fr"?"fr":"en"} busy={pa.busy}>
   <form className="form-stack" noValidate aria-label={t("asset.recordPartAria")} onSubmit={e=>{e.preventDefault();pa.run(async()=>{
     await call(base+"work-orders/"+item.id+"/parts",{method:"POST",body:{...compact(p),quantity:qty,commandId:uuidV4()}});
     setP({partRef:"",lotRef:"",quantity:"",unit:"",stockMovementRef:""});setPartOpen(false);
    },t("asset.partUsageRecorded"));}}>
    <div className={styles.opsFields}>
     <Field id="m23x-part" label={t("asset.partReference")} value={p.partRef} onChange={x=>setP(o=>({...o,partRef:x}))} required/>
     <Field id="m23x-lot" label={t("asset.lot")} value={p.lotRef} onChange={x=>setP(o=>({...o,lotRef:x}))}/>
     <Field id="m23x-qty" label={t("asset.quantity")} type="number" value={p.quantity} onChange={x=>setP(o=>({...o,quantity:x}))} required/>
     <Field id="m23x-unit" label={t("asset.unit")} value={p.unit} onChange={x=>setP(o=>({...o,unit:x}))} required/>
     <Field id="m23x-sm" label={t("asset.stockMovementReferenceOptionalUnverified")} value={p.stockMovementRef} onChange={x=>setP(o=>({...o,stockMovementRef:x}))}/>
    </div>
    <p className={styles.caption}>{t("asset.recordsAReferenceOnlyStores")}</p>
    <button type="submit" className="button-primary" disabled={pa.busy||!p.partRef.trim()||!p.unit.trim()||!(qty>0)}><PackagePlus aria-hidden="true"/>{t("asset.recordPart")}</button>
    <Live notice={partOpen?pa.notice:""}/>
   </form>
   </InFrontDialog>
  </Section>
  <Section id="m23x-calib" title={t("asset.calibration")}>
   {UUID.test(assetRef)?<form className="form-stack" noValidate aria-label={t("asset.recordCalibAria")} onSubmit={e=>{e.preventDefault();ka.run(async()=>{
     await call(base+"assets/"+assetRef+"/calibrations",{method:"POST",body:{...compact(k,["performedAt","nextDueAt"]),commandId:uuidV4()}});
     setK({performedAt:"",nextDueAt:"",evidenceRef:""});
    },t("asset.calibrationRecorded"));}}>
    <div className={styles.opsFields}>
     <Field id="m23x-cp" label={t("asset.performedAt")} type="datetime-local" value={k.performedAt} onChange={x=>setK(o=>({...o,performedAt:x}))} required/>
     <Field id="m23x-cn" label={t("asset.nextDue")} type="datetime-local" value={k.nextDueAt} onChange={x=>setK(o=>({...o,nextDueAt:x}))} required/>
     <Field id="m23x-ce" label={t("asset.trustedEvidenceReference")} value={k.evidenceRef} onChange={x=>setK(o=>({...o,evidenceRef:x}))} required/>
    </div>
    <button type="submit" className="button" disabled={ka.busy||!k.performedAt||!k.nextDueAt||!k.evidenceRef.trim()}><Gauge aria-hidden="true"/>{t("asset.recordCalibration")}</button>
    <p className={styles.caption}>{T.evidence}</p>
    <Live notice={ka.notice}/>
   </form>:<p className={styles.caption}>{t("asset.theWorkOrderHasNo")}</p>}
  </Section>
  <Section id="m23x-cost" title={t("asset.repairCostAndServiceDocuments")}>
   <form className="form-stack" noValidate aria-label={t("asset.recordCostAria")} onSubmit={e=>{e.preventDefault();ca.run(async()=>{
     await call(base+"work-orders/"+item.id+"/costs",{method:"POST",body:{...compact(c),amountMinor:amount,commandId:uuidV4()}});
     setC({amountMinor:"",currency:hospitalCurrency,costCentreRef:"",noteRef:""});
    },t("asset.costReferenceRecorded"));}}>
    <div className={styles.opsFields}>
     <Field id="m23x-am" label={t("asset.amountMinorUnits")} type="number" value={c.amountMinor} onChange={x=>setC(o=>({...o,amountMinor:x}))} required/>
     <Field id="m23x-cur" label={t("asset.currencyIso4217")} hint={x.currencyHint} value={c.currency} onChange={x=>setC(o=>({...o,currency:x.toUpperCase()}))} required/>
     <Field id="m23x-cc" label={t("asset.costCentreReference")} value={c.costCentreRef} onChange={x=>setC(o=>({...o,costCentreRef:x}))} required/>
     <Field id="m23x-nr" label={t("asset.noteReference")} value={c.noteRef} onChange={x=>setC(o=>({...o,noteRef:x}))}/>
    </div>
    <button type="submit" className="button" disabled={ca.busy||!Number.isSafeInteger(amount)||amount<0||!c.amountMinor||!/^[A-Z]{3}$/.test(c.currency)||!c.costCentreRef.trim()}><Receipt aria-hidden="true"/>{t("asset.recordCostReference")}</button>
    <p className={styles.caption}>{t("asset.administrativeReferenceNothingIsPosted")}</p>
    <Live notice={ca.notice}/>
   </form>
   <form className="form-stack" noValidate aria-label={t("asset.recordServiceAria")} onSubmit={e=>{e.preventDefault();sa.run(async()=>{
     await call(base+"work-orders/"+item.id+"/service-references",{method:"POST",body:{...compact(s),commandId:uuidV4()}});
     setS({kind:"",externalRef:"",issuerName:""});
    },t("asset.documentReferenceRecorded"));}}>
    <div className={styles.opsFields}>
     <Field id="m23x-sk" label={t("asset.documentKind")} value={s.kind} onChange={x=>setS(o=>({...o,kind:x}))} options={serviceKinds} required/>
     <Field id="m23x-sr" label={t("asset.externalReference")} value={s.externalRef} onChange={x=>setS(o=>({...o,externalRef:x}))} required/>
     <Field id="m23x-si" label={t("asset.issuer")} value={s.issuerName} onChange={x=>setS(o=>({...o,issuerName:x}))} required/>
    </div>
    <button type="submit" className="button" disabled={sa.busy||!s.kind||!s.externalRef.trim()||!s.issuerName.trim()}><FileText aria-hidden="true"/>{t("asset.recordDocumentReference")}</button>
    <p className={styles.caption}>{t("asset.unattestedNeverSatisfiesATrusted")}</p>
    <Live notice={sa.notice}/>
   </form>
  </Section>
  <Section id="m23x-submit" title={t("asset.submitMaintenanceRecord")}>
   <Decision item={item} steps={steps} action="COMPLETE_WORK" icon={Send} label={t("asset.submitMaintenanceRecord2")} call={call} onChanged={onChanged}
    specs={[{key:"description",label:t("asset.findingsAndWorkPerformed"),type:"textarea"},{key:"inspectionRef",label:t("asset.safetyTestInspectionReference")}]}
    defaults={{description:String(f.description||""),inspectionRef:String(f.inspectionRef||"")}}/>
  </Section>
 </section>;
}

export function AssetDisposition({item,steps,call,onChanged}:Omit<Props,"screenId">){
 const {lang,t}=useT();const T=useLabels(T_K);
 const disposal=useFacilityCodes(SETTINGS,"disposal_methods",DISPOSAL,lang,c=>codeLabel(t,c));
 const asset=item.recordType==="ASSET";const wo=item.recordType==="WORK_ORDER";
 const x=EXTRA[lang==="fr"?"fr":"en"];
 const orders=useRead<M23Item[]>(call,asset?"M23/items?limit=100":null,item.version);
 const verified=(orders.data||[]).filter(o=>o.recordType==="WORK_ORDER"&&o.status==="WORK_VERIFIED"&&o.fields.assetRef===item.id)
  .map(o=>({code:o.id,label:String(o.fields.title||x.unnamed)}));
 if(!asset&&!wo)return <Wrong/>;
 const f=item.fields;
 return <section className={styles.opsPanel} aria-labelledby="m23-s05-h">
  <h3 id="m23-s05-h">{t("asset.returnToServiceOrRetirement")}</h3>
  <RequiredNote lang={lang}/>
  <Section id="m23r-status" title={t("asset.statusAndReview")}>
   <Dl rows={[[t("asset.record"),codeLabel(t,item.recordType)],[t("asset.status"),codeLabel(t,item.status)],
    [t("asset.safetyTestInspectionReference2"),f.inspectionRef],[t("asset.condition"),f.conditionCode],
    [t("asset.disposalEvidence"),f.disposalRef],[t("asset.disposalMethod"),f.disposalMethod]]}/>
   <p className={styles.caption}>{T.independent}</p>
  </Section>
  {asset&&<Holds assetId={item.id} call={call} onChanged={onChanged}/>}
  {asset&&<AssetHistory assetId={item.id} call={call} tick={item.version}/>}
  <Section id="m23r-decision" title={t("asset.approveAssetDisposition")}>
   {asset&&<>
    <Decision item={item} steps={steps} action="RETURN_TO_SERVICE" icon={RotateCcw} label={t("asset.returnToService")} call={call} onChanged={onChanged}
     specs={[{key:"workOrderRef",label:t("asset.verifiedWorkOrderReference"),options:verified,hint:orders.phase==="loading"?T.loading:orders.phase!=="ready"?x.ordersFailed:verified.length?undefined:x.noVerified},{key:"inspectionRef",label:t("asset.safetyTestInspectionReference2")}]}
     defaults={{inspectionRef:String(f.inspectionRef||""),workOrderRef:String(f.workOrderRef||"")}}/>
    <Decision item={item} steps={steps} action="RETIRE" icon={Archive} label={t("asset.retireAsset")} call={call} onChanged={onChanged}
     specs={[{key:"disposalMethod",label:t("asset.disposalMethod"),options:disposal},{key:"disposalRef",label:t("asset.disposalEvidenceReference")}]}
     defaults={{disposalRef:String(f.disposalRef||""),disposalMethod:String(f.disposalMethod||"")}}/>
   </>}
   {wo&&<Decision item={item} steps={steps} action="VERIFY_WORK" icon={ShieldCheck} label={t("asset.verifyWorkIndependently")} call={call} onChanged={onChanged}
    specs={[{key:"workOrderRef",label:t("asset.workOrderReference"),options:[{code:item.id,label:String(f.title||x.thisOrder)}]}]} defaults={{workOrderRef:item.id}}/>}
  </Section>
 </section>;
}

/** Transition actions the dedicated panel itself renders (as a Decision form) for this screen and record type; the generic workbench list hides exactly these so each transition is reachable once. */
export function m23PanelActions(screenId:string,recordType:string):string[]{
 if(screenId==="M23-S02"&&recordType==="ASSET")return ["COMMISSION","ACTIVATE"];
 if(screenId==="M23-S04"&&recordType==="WORK_ORDER")return ["COMPLETE_WORK"];
 if(screenId==="M23-S05"&&recordType==="ASSET")return ["RETURN_TO_SERVICE","RETIRE"];
 if(screenId==="M23-S05"&&recordType==="WORK_ORDER")return ["VERIFY_WORK"];
 return [];
}

export function M23DetailScreens(p:Props){
 if(p.screenId==="M23-S02")return <AssetCommissioning key={p.item.id} item={p.item} steps={p.steps} call={p.call} onChanged={p.onChanged}/>;
 if(p.screenId==="M23-S04")return <MaintenanceExecution key={p.item.id} item={p.item} steps={p.steps} call={p.call} onChanged={p.onChanged}/>;
 if(p.screenId==="M23-S05")return <AssetDisposition key={p.item.id} item={p.item} steps={p.steps} call={p.call} onChanged={p.onChanged}/>;
 return null;
}
