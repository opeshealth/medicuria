"use client";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../../app/workforce/operations/operations.module.css";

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

export const T={
 supplierNote:"Supplier, warranty and installation date are optional administrative records entered by staff; an empty value means not recorded · Le fournisseur, la garantie et la date d'installation sont des enregistrements administratifs facultatifs saisis par le personnel ; une valeur vide signifie non consigné.",
 absent:"Not recorded in this system · Non consigné dans ce système",
 none:"None · Aucun",loading:"Loading… · Chargement…",
 denied:"You do not have permission to view this · Vous n'avez pas l'autorisation de voir ceci",
 unavailable:"Data temporarily unavailable · Données temporairement indisponibles",
 wrongType:"Select a record of the type this screen handles · Sélectionnez un enregistrement du type géré par cet écran",
 noStep:"No decision is available for the current state, or your role cannot take it · Aucune décision disponible pour l'état actuel ou votre rôle ne le permet pas",
 independent:"Independent reviewer required: the approver must differ from the person who prepared the record · Réviseur indépendant requis : l'approbateur doit différer de la personne qui a préparé le dossier",
 evidence:"Evidence references are checked by the server and are never self-attested · Les références de preuve sont vérifiées par le serveur et jamais auto-attestées"
};
const HOLD_KINDS=["SAFETY_RECALL","OUT_OF_SERVICE_HOLD"];
const HOLD_REASONS=["MANUFACTURER_RECALL","REGULATOR_NOTICE","INTERNAL_SAFETY_CONCERN","FAILED_SAFETY_TEST","SUSPECTED_FAULT"];
const DISPOSAL=["SCRAP","RECYCLE","DONATE","RETURN_TO_SUPPLIER","TRANSFER"];
const SERVICE_KINDS=["SUPPLIER_REPORT","ENGINEER_CERTIFICATE","MANUFACTURER_BULLETIN"];
const base="M23/maintenance/";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function show(v:unknown){return v===null||v===undefined||v===""?"—":String(v);}
export function stamp(v:unknown){
 if(typeof v!=="string")return "—";
 const d=new Date(v);
 return Number.isNaN(d.getTime())?"—":d.toISOString().replace("T"," ").slice(0,16)+" UTC";
}
export function failure(e:unknown){return e instanceof Error?e.message.replaceAll("_"," "):"request failed";}
/** Trimmed non-empty values only; instants are normalised to UTC ISO so the server never parses a local string. */
export function compact(values:Record<string,string>,instants:string[]=[]){
 const out:Record<string,string>={};
 for(const [k,raw] of Object.entries(values)){
  const v=(raw||"").trim();if(!v)continue;
  if(instants.includes(k)){const d=new Date(v);if(Number.isNaN(d.getTime()))throw new Error("invalid date "+k);out[k]=d.toISOString();}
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
 if(phase==="loading")return <p role="status">{T.loading}</p>;
 if(phase==="denied")return <p role="alert">{T.denied}</p>;
 if(phase==="unavailable")return <p role="alert">{T.unavailable}</p>;
 return null;
}
function Section({id,title,children}:{id:string;title:string;children:ReactNode}){
 return <section className={styles.opsPanel} aria-labelledby={id}><h4 id={id}>{title}</h4>{children}</section>;
}
function Field({id,label,value,onChange,type="text",options,required}:{id:string;label:string;value:string;onChange:(v:string)=>void;
 type?:string;options?:string[];required?:boolean}){
 return <label className={styles.opsField} htmlFor={id}><span>{label}</span>
  {options?<select id={id} value={value} onChange={e=>onChange(e.target.value)} required={required}>
   <option value="">—</option>{options.map(o=><option key={o} value={o}>{o.replaceAll("_"," ")}</option>)}</select>:
   <input id={id} type={type} value={value} onChange={e=>onChange(e.target.value)} maxLength={160} autoComplete="off" required={required}/>}
 </label>;
}
function Dl({rows}:{rows:[string,unknown][]}){
 return <dl className={styles.opsDetails}>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{show(v)}</dd></div>)}</dl>;
}

/** Runs a mutating call, shows the server verdict in a live region, then refreshes. */
function useAction(onDone:()=>void){
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const run=useCallback(async(op:()=>Promise<unknown>,ok:string)=>{
  setBusy(true);setNotice("");
  try{await op();setNotice(ok);onDone();}
  catch(e){setNotice("Request not completed · Requête non aboutie: "+failure(e));}
  finally{setBusy(false);}
 },[onDone]);
 return {busy,notice,run};
}
function Live({notice}:{notice:string}){return <p role="status" aria-live="polite" className={styles.caption}>{notice}</p>;}

type Spec={key:string;label:string;options?:string[];type?:string;optional?:boolean};
/** One lifecycle decision wired to the item transition endpoint. Renders nothing actionable when the server offers no such step. */
function Decision({item,steps,action,label,specs,defaults,call,onChanged}:{item:M23Item;steps:M23Step[];action:string;label:string;specs:Spec[];
 defaults?:Record<string,string>;call:Call;onChanged:()=>void}){
 const step=steps.find(s=>s.action===action);
 const [v,setV]=useState<Record<string,string>>({});
 const {busy,notice,run}=useAction(onChanged);
 const val=(k:string)=>v[k]!==undefined?v[k]:(defaults?.[k]||"");
 if(!step)return <p className={styles.caption}><strong>{label}</strong>: {T.noStep}</p>;
 const ready=specs.every(s=>s.optional||val(s.key).trim());
 return <form aria-label={label} onSubmit={e=>{e.preventDefault();
  run(async()=>{
   const fields=compact(Object.fromEntries(specs.map(s=>[s.key,val(s.key)])));
   await call("M23/items/"+item.id+"/transitions",{method:"POST",body:{action,expectedVersion:item.version,commandId:crypto.randomUUID(),fields}});
  },label+" recorded · enregistré");}}>
  <div className={styles.opsFields}>{specs.map(s=><Field key={s.key} id={"m23d-"+action+"-"+s.key} label={s.label} value={val(s.key)}
   onChange={x=>setV(o=>({...o,[s.key]:x}))} options={s.options} type={s.type} required={!s.optional}/>)}</div>
  <p className={styles.caption}>{"→ "+step.to.replaceAll("_"," ")}{step.makerChecker?" · "+T.independent:""}{step.evidence?" · "+T.evidence:""}</p>
  <button type="submit" className={styles.opsPrimary} disabled={busy||!ready}>{busy?"…":label}</button>
  <Live notice={notice}/>
 </form>;
}

type HoldsResult=Row[];
function Holds({assetId,call,onChanged}:{assetId:string;call:Call;onChanged:()=>void}){
 const [tick,setTick]=useState(0);
 const bump=useCallback(()=>{setTick(n=>n+1);onChanged();},[onChanged]);
 const {phase,data}=useRead<HoldsResult>(call,base+"holds?activeOnly=true&limit=200",tick);
 const mine=(data||[]).filter(h=>h.assetRef===assetId);
 const [place,setPlace]=useState({kind:"",reasonCode:"",noticeRef:""});
 const [rel,setRel]=useState<Record<string,string>>({});
 const placing=useAction(bump);const releasing=useAction(bump);
 return <Section id="m23d-holds" title="Safety status and restrictions · Statut de sécurité et restrictions">
  <Gate phase={phase}/>
  {phase==="ready"&&(mine.length===0?<p>No active safety hold · Aucun blocage de sécurité actif</p>:
   <ul>{mine.map(h=>{const id=String(h.holdId);return <li key={id}>
    <strong>{show(h.kind).replaceAll("_"," ")}</strong> · {show(h.reasonCode).replaceAll("_"," ")} · {show(h.noticeRef)} · {stamp(h.placedAt)}
    <form aria-label={"Release hold "+id} onSubmit={e=>{e.preventDefault();releasing.run(async()=>{
      await call(base+"holds/"+id+"/release",{method:"POST",body:{releaseRef:(rel[id]||"").trim(),commandId:crypto.randomUUID()}});
     },"Hold released · Blocage levé");}}>
     <Field id={"m23d-rel-"+id} label="Release reference · Référence de levée" value={rel[id]||""} onChange={x=>setRel(o=>({...o,[id]:x}))} required/>
     <button type="submit" disabled={releasing.busy||!(rel[id]||"").trim()}>Release hold · Lever le blocage</button>
    </form></li>;})}</ul>)}
  <Live notice={releasing.notice}/>
  <form aria-label="Place hold" onSubmit={e=>{e.preventDefault();placing.run(async()=>{
    await call(base+"assets/"+assetId+"/holds",{method:"POST",body:{...place,noticeRef:place.noticeRef.trim(),commandId:crypto.randomUUID()}});
    setPlace({kind:"",reasonCode:"",noticeRef:""});
   },"Hold placed · Blocage posé");}}>
   <div className={styles.opsFields}>
    <Field id="m23d-hold-kind" label="Hold kind · Type de blocage" value={place.kind} onChange={x=>setPlace(o=>({...o,kind:x}))} options={HOLD_KINDS} required/>
    <Field id="m23d-hold-reason" label="Reason · Motif" value={place.reasonCode} onChange={x=>setPlace(o=>({...o,reasonCode:x}))} options={HOLD_REASONS} required/>
    <Field id="m23d-hold-notice" label="Notice reference (unverified pointer) · Référence de l'avis (non vérifiée)" value={place.noticeRef} onChange={x=>setPlace(o=>({...o,noticeRef:x}))} required/>
   </div>
   <button type="submit" disabled={placing.busy||!place.kind||!place.reasonCode||!place.noticeRef.trim()}>Place safety hold · Poser un blocage de sécurité</button>
   <Live notice={placing.notice}/>
  </form>
  <p className={styles.caption}>A hold blocks activation and return to service until released by a different person · Un blocage interdit l'activation et la remise en service jusqu'à sa levée par une autre personne</p>
 </Section>;
}
type History={events?:Row[];occurrences?:Row[];calibrations?:Row[]};
function AssetHistory({assetId,call,tick}:{assetId:string;call:Call;tick:number}){
 const {phase,data}=useRead<History>(call,base+"assets/"+assetId+"/history?limit=20",tick);
 const ev=data?.events||[];const cal=data?.calibrations||[];
 return <Section id="m23d-history" title="Lifecycle history and calibrations · Historique du cycle de vie et étalonnages">
  <Gate phase={phase}/>
  {phase==="ready"&&<>
   <h5>Calibrations · Étalonnages</h5>
   {cal.length===0?<p>{T.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label="Calibrations · Étalonnages"><table className={styles.opsTable}>
    <thead><tr><th scope="col">Performed · Réalisé</th><th scope="col">Next due · Prochaine échéance</th></tr></thead>
    <tbody>{cal.map(c=><tr key={show(c.calibrationId)}><td>{stamp(c.performedAt)}</td><td>{stamp(c.nextDueAt)}</td></tr>)}</tbody></table></div>}
   <h5>Audit events · Événements d'audit</h5>
   {ev.length===0?<p>{T.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label="Audit events · Événements d'audit"><table className={styles.opsTable}>
    <thead><tr><th scope="col">When · Quand</th><th scope="col">Action</th><th scope="col">From · De</th><th scope="col">To · Vers</th></tr></thead>
    <tbody>{ev.map((e,i)=><tr key={i}><td>{stamp(e.occurredAt)}</td><td>{show(e.action)}</td><td>{show(e.fromStatus)}</td><td>{show(e.toStatus)}</td></tr>)}</tbody></table></div>}
  </>}
 </Section>;
}

function Wrong(){return <p role="status">{T.wrongType}</p>;}

export function AssetCommissioning({item,steps,call,onChanged}:Omit<Props,"screenId">){
 if(item.recordType!=="ASSET")return <Wrong/>;
 const f=item.fields;
 return <section className={styles.opsPanel} aria-labelledby="m23-s02-h">
  <h3 id="m23-s02-h">Asset detail and commissioning · Détail de l'équipement et mise en service</h3>
  <Section id="m23d-identity" title="Identity and installation · Identité et installation">
   <Dl rows={[["Status · Statut",item.status.replaceAll("_"," ")],["Serial · N° de série",f.serial],["Manufacturer · Fabricant",f.manufacturer],
    ["Model · Modèle",f.model],["Location · Emplacement",f.locationRef],["Safety class · Classe de sécurité",f.safetyClass]]}/>
   <Dl rows={[["Supplier · Fournisseur",f.supplierName],["Installation date · Date d'installation",f.installedOn],["Warranty expiry · Fin de garantie",f.warrantyExpiresOn]]}/>
   <p className={styles.caption}>{T.supplierNote}</p>
  </Section>
  <Section id="m23d-evidence" title="Commissioning evidence · Preuve de mise en service">
   <Dl rows={[["Independent inspection reference · Référence d'inspection indépendante",f.inspectionRef]]}/>
   <p className={styles.caption}>{T.evidence}</p>
  </Section>
  <Holds assetId={item.id} call={call} onChanged={onChanged}/>
  <AssetHistory assetId={item.id} call={call} tick={item.version}/>
  <Section id="m23d-decision" title="Record commissioning decision · Enregistrer la décision de mise en service">
   <Decision item={item} steps={steps} action="COMMISSION" label="Commission asset · Mettre en service (réception)" call={call} onChanged={onChanged}
    specs={[{key:"serial",label:"Serial · N° de série"},{key:"locationRef",label:"Location · Emplacement"},{key:"inspectionRef",label:"Inspection reference · Référence d'inspection"},
     {key:"supplierName",label:"Supplier (optional) · Fournisseur (facultatif)",optional:true},
     {key:"installedOn",label:"Installation date, YYYY-MM-DD (optional) · Date d'installation (facultatif)",optional:true},
     {key:"warrantyExpiresOn",label:"Warranty expiry, YYYY-MM-DD (optional) · Fin de garantie (facultatif)",optional:true}]}
    defaults={{serial:String(f.serial||""),locationRef:String(f.locationRef||""),inspectionRef:String(f.inspectionRef||""),supplierName:String(f.supplierName||""),installedOn:String(f.installedOn||""),warrantyExpiresOn:String(f.warrantyExpiresOn||"")}}/>
   <Decision item={item} steps={steps} action="ACTIVATE" label="Activate asset · Activer l'équipement" specs={[]} call={call} onChanged={onChanged}/>
  </Section>
 </section>;
}

type Parts=Row[];
export function MaintenanceExecution({item,steps,call,onChanged}:Omit<Props,"screenId">){
 const [tick,setTick]=useState(0);
 const bump=useCallback(()=>{setTick(n=>n+1);onChanged();},[onChanged]);
 const isWo=item.recordType==="WORK_ORDER";
 const parts=useRead<Parts>(call,isWo?base+"work-orders/"+item.id+"/parts?limit=100":null,tick);
 const [p,setP]=useState({partRef:"",lotRef:"",quantity:"",unit:"",stockMovementRef:""});
 const [c,setC]=useState({amountMinor:"",currency:"",costCentreRef:"",noteRef:""});
 const [s,setS]=useState({kind:"",externalRef:"",issuerName:""});
 const [k,setK]=useState({performedAt:"",nextDueAt:"",evidenceRef:""});
 const pa=useAction(bump),ca=useAction(bump),sa=useAction(bump),ka=useAction(bump);
 if(!isWo)return <Wrong/>;
 const f=item.fields;const assetRef=String(f.assetRef||"");
 const qty=Number(p.quantity);const amount=Number(c.amountMinor);
 return <section className={styles.opsPanel} aria-labelledby="m23-s04-h">
  <h3 id="m23-s04-h">Maintenance execution · Exécution de la maintenance</h3>
  <Section id="m23x-order" title="Work order · Ordre de travail">
   <Dl rows={[["Status · Statut",item.status.replaceAll("_"," ")],["Asset · Équipement",f.assetRef],["Technician · Technicien",f.technicianRef],["Severity · Gravité",f.severity],
    ["Due · Échéance",stamp(f.dueAt)],["Findings and work · Constats et travaux",f.description]]}/>
  </Section>
  <Section id="m23x-parts" title="Parts used · Pièces utilisées">
   <Gate phase={parts.phase}/>
   {parts.phase==="ready"&&((parts.data||[]).length===0?<p>{T.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label="Parts used · Pièces utilisées"><table className={styles.opsTable}>
    <thead><tr><th scope="col">Part · Pièce</th><th scope="col">Lot</th><th scope="col">Qty · Qté</th><th scope="col">Unit · Unité</th><th scope="col">Recorded · Enregistré</th></tr></thead>
    <tbody>{(parts.data||[]).map(r=><tr key={show(r.usageId)}><td>{show(r.partRef)}</td><td>{show(r.lotRef)}</td><td>{show(r.quantity)}</td><td>{show(r.unit)}</td><td>{stamp(r.recordedAt)}</td></tr>)}</tbody></table></div>)}
   <form aria-label="Record part used" onSubmit={e=>{e.preventDefault();pa.run(async()=>{
     await call(base+"work-orders/"+item.id+"/parts",{method:"POST",body:{...compact(p),quantity:qty,commandId:crypto.randomUUID()}});
     setP({partRef:"",lotRef:"",quantity:"",unit:"",stockMovementRef:""});
    },"Part usage recorded · Utilisation enregistrée");}}>
    <div className={styles.opsFields}>
     <Field id="m23x-part" label="Part reference · Réf. pièce" value={p.partRef} onChange={x=>setP(o=>({...o,partRef:x}))} required/>
     <Field id="m23x-lot" label="Lot" value={p.lotRef} onChange={x=>setP(o=>({...o,lotRef:x}))}/>
     <Field id="m23x-qty" label="Quantity · Quantité" type="number" value={p.quantity} onChange={x=>setP(o=>({...o,quantity:x}))} required/>
     <Field id="m23x-unit" label="Unit · Unité" value={p.unit} onChange={x=>setP(o=>({...o,unit:x}))} required/>
     <Field id="m23x-sm" label="Stock movement reference (optional, unverified) · Réf. mouvement de stock (facultatif)" value={p.stockMovementRef} onChange={x=>setP(o=>({...o,stockMovementRef:x}))}/>
    </div>
    <button type="submit" disabled={pa.busy||!p.partRef.trim()||!p.unit.trim()||!(qty>0)}>Record part · Enregistrer la pièce</button>
    <p className={styles.caption}>Records a reference only; stores inventory is not decremented · Enregistre une référence seulement ; le stock n'est pas décrémenté</p>
    <Live notice={pa.notice}/>
   </form>
  </Section>
  <Section id="m23x-calib" title="Calibration · Étalonnage">
   {UUID.test(assetRef)?<form aria-label="Record calibration" onSubmit={e=>{e.preventDefault();ka.run(async()=>{
     await call(base+"assets/"+assetRef+"/calibrations",{method:"POST",body:{...compact(k,["performedAt","nextDueAt"]),commandId:crypto.randomUUID()}});
     setK({performedAt:"",nextDueAt:"",evidenceRef:""});
    },"Calibration recorded · Étalonnage enregistré");}}>
    <div className={styles.opsFields}>
     <Field id="m23x-cp" label="Performed at · Réalisé le" type="datetime-local" value={k.performedAt} onChange={x=>setK(o=>({...o,performedAt:x}))} required/>
     <Field id="m23x-cn" label="Next due · Prochaine échéance" type="datetime-local" value={k.nextDueAt} onChange={x=>setK(o=>({...o,nextDueAt:x}))} required/>
     <Field id="m23x-ce" label="Trusted evidence reference · Référence de preuve fiable" value={k.evidenceRef} onChange={x=>setK(o=>({...o,evidenceRef:x}))} required/>
    </div>
    <button type="submit" disabled={ka.busy||!k.performedAt||!k.nextDueAt||!k.evidenceRef.trim()}>Record calibration · Enregistrer l'étalonnage</button>
    <p className={styles.caption}>{T.evidence}</p>
    <Live notice={ka.notice}/>
   </form>:<p className={styles.caption}>The work order has no linked asset UUID, so calibration cannot be recorded here · L'ordre n'a pas d'équipement lié</p>}
  </Section>
  <Section id="m23x-cost" title="Repair cost and service documents · Coût et documents de service">
   <form aria-label="Record cost reference" onSubmit={e=>{e.preventDefault();ca.run(async()=>{
     await call(base+"work-orders/"+item.id+"/costs",{method:"POST",body:{...compact(c),amountMinor:amount,commandId:crypto.randomUUID()}});
     setC({amountMinor:"",currency:"",costCentreRef:"",noteRef:""});
    },"Cost reference recorded · Référence de coût enregistrée");}}>
    <div className={styles.opsFields}>
     <Field id="m23x-am" label="Amount, minor units · Montant, unités mineures" type="number" value={c.amountMinor} onChange={x=>setC(o=>({...o,amountMinor:x}))} required/>
     <Field id="m23x-cur" label="Currency (ISO 4217) · Devise" value={c.currency} onChange={x=>setC(o=>({...o,currency:x.toUpperCase()}))} required/>
     <Field id="m23x-cc" label="Cost centre reference · Centre de coût" value={c.costCentreRef} onChange={x=>setC(o=>({...o,costCentreRef:x}))} required/>
     <Field id="m23x-nr" label="Note reference · Référence de note" value={c.noteRef} onChange={x=>setC(o=>({...o,noteRef:x}))}/>
    </div>
    <button type="submit" disabled={ca.busy||!Number.isSafeInteger(amount)||amount<0||!c.amountMinor||!/^[A-Z]{3}$/.test(c.currency)||!c.costCentreRef.trim()}>Record cost reference · Enregistrer le coût</button>
    <p className={styles.caption}>Administrative reference; nothing is posted to a ledger · Référence administrative ; aucune écriture comptable</p>
    <Live notice={ca.notice}/>
   </form>
   <form aria-label="Record service document reference" onSubmit={e=>{e.preventDefault();sa.run(async()=>{
     await call(base+"work-orders/"+item.id+"/service-references",{method:"POST",body:{...compact(s),commandId:crypto.randomUUID()}});
     setS({kind:"",externalRef:"",issuerName:""});
    },"Document reference recorded · Référence de document enregistrée");}}>
    <div className={styles.opsFields}>
     <Field id="m23x-sk" label="Document kind · Type de document" value={s.kind} onChange={x=>setS(o=>({...o,kind:x}))} options={SERVICE_KINDS} required/>
     <Field id="m23x-sr" label="External reference · Référence externe" value={s.externalRef} onChange={x=>setS(o=>({...o,externalRef:x}))} required/>
     <Field id="m23x-si" label="Issuer · Émetteur" value={s.issuerName} onChange={x=>setS(o=>({...o,issuerName:x}))} required/>
    </div>
    <button type="submit" disabled={sa.busy||!s.kind||!s.externalRef.trim()||!s.issuerName.trim()}>Record document reference · Enregistrer la référence</button>
    <p className={styles.caption}>Unattested: never satisfies a trusted-evidence gate · Non attesté : ne satisfait jamais une exigence de preuve fiable</p>
    <Live notice={sa.notice}/>
   </form>
  </Section>
  <Section id="m23x-submit" title="Submit maintenance record · Soumettre le dossier de maintenance">
   <Decision item={item} steps={steps} action="COMPLETE_WORK" label="Submit maintenance record · Soumettre le dossier" call={call} onChanged={onChanged}
    specs={[{key:"description",label:"Findings and work performed · Constats et travaux réalisés"},{key:"inspectionRef",label:"Safety test / inspection reference · Référence du test de sécurité"}]}
    defaults={{description:String(f.description||""),inspectionRef:String(f.inspectionRef||"")}}/>
  </Section>
 </section>;
}

export function AssetDisposition({item,steps,call,onChanged}:Omit<Props,"screenId">){
 const asset=item.recordType==="ASSET";const wo=item.recordType==="WORK_ORDER";
 if(!asset&&!wo)return <Wrong/>;
 const f=item.fields;
 return <section className={styles.opsPanel} aria-labelledby="m23-s05-h">
  <h3 id="m23-s05-h">Return to service or retirement · Remise en service ou retrait</h3>
  <Section id="m23r-status" title="Status and review · Statut et révision">
   <Dl rows={[["Record · Dossier",item.recordType.replaceAll("_"," ")],["Status · Statut",item.status.replaceAll("_"," ")],
    ["Safety test / inspection reference · Réf. du test de sécurité",f.inspectionRef],["Condition · État",f.conditionCode],
    ["Disposal evidence · Preuve d'élimination",f.disposalRef],["Disposal method · Mode d'élimination",f.disposalMethod]]}/>
   <p className={styles.caption}>{T.independent}</p>
  </Section>
  {asset&&<Holds assetId={item.id} call={call} onChanged={onChanged}/>}
  {asset&&<AssetHistory assetId={item.id} call={call} tick={item.version}/>}
  <Section id="m23r-decision" title="Approve asset disposition · Approuver la disposition de l'équipement">
   {asset&&<>
    <Decision item={item} steps={steps} action="RETURN_TO_SERVICE" label="Return to service · Remettre en service" call={call} onChanged={onChanged}
     specs={[{key:"workOrderRef",label:"Verified work order reference · Réf. de l'ordre vérifié"},{key:"inspectionRef",label:"Safety test / inspection reference · Réf. du test de sécurité"}]}
     defaults={{inspectionRef:String(f.inspectionRef||""),workOrderRef:String(f.workOrderRef||"")}}/>
    <Decision item={item} steps={steps} action="RETIRE" label="Retire asset · Retirer l'équipement" call={call} onChanged={onChanged}
     specs={[{key:"disposalMethod",label:"Disposal method · Mode d'élimination",options:DISPOSAL},{key:"disposalRef",label:"Disposal evidence reference · Réf. de preuve d'élimination"}]}
     defaults={{disposalRef:String(f.disposalRef||""),disposalMethod:String(f.disposalMethod||"")}}/>
   </>}
   {wo&&<Decision item={item} steps={steps} action="VERIFY_WORK" label="Verify work independently · Vérifier le travail" call={call} onChanged={onChanged}
    specs={[{key:"workOrderRef",label:"Work order reference · Réf. de l'ordre de travail"}]} defaults={{workOrderRef:item.id}}/>}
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
 if(p.screenId==="M23-S02")return <AssetCommissioning item={p.item} steps={p.steps} call={p.call} onChanged={p.onChanged}/>;
 if(p.screenId==="M23-S04")return <MaintenanceExecution item={p.item} steps={p.steps} call={p.call} onChanged={p.onChanged}/>;
 if(p.screenId==="M23-S05")return <AssetDisposition item={p.item} steps={p.steps} call={p.call} onChanged={p.onChanged}/>;
 return null;
}
