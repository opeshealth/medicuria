"use client";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";
import {m22RefusalMessage} from "../lib/m22-stock-class";

/**
 * M22 stores controls inside the existing M22 workstation screens (no new route):
 * S01 reorder/expiry reports + lot expiry, S03 printable issue note, S04 bin transfer, S05 count -> variance review ->
 * reason-coded maker-checker adjustment. Every call goes through the signed-session BFF; the server decides authorisation.
 */
type Row=Record<string,string|number|boolean|null>;
type Props={screenId:string;selectedItemId:string|null};
const endpoint="/api/operations/proxy/";
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
async function call<T>(path:string,init?:{method:"POST";body:unknown}):Promise<T>{
 const res=await fetch(endpoint+path,{
  method:init?.method||"GET",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
  ...(init?{body:JSON.stringify(init.body)}:{})
 });
 let value:unknown;
 try{value=await res.json();}catch{throw new Error("Response unavailable or invalid.");}
 if(!res.ok){
  throw new Error(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable");
 }
 return value as T;
}
function friendly(e:unknown){return e instanceof Error?(m22RefusalMessage(e.message)||e.message.replaceAll("_"," ")):"Request failed";}
const REASONS=["DAMAGED","EXPIRED_WRITE_OFF","LOST","FOUND","DATA_CORRECTION","COUNT_VARIANCE"];
function Table({rows,label}:{rows:Row[];label:string}){
 if(rows.length===0)return <p className={styles.caption}>None.</p>;
 const keys=Object.keys(rows[0]);
 return <div className={styles.opsTableWrap} role="region" aria-label={label} tabIndex={0}>
  <table className={styles.opsTable}><thead><tr>{keys.map(k=><th key={k} scope="col">{k}</th>)}</tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>{keys.map(k=><td key={k}>{r[k]===null||r[k]===undefined?"—":String(r[k])}</td>)}</tr>)}</tbody>
  </table></div>;
}
export function StoresControlPanel({screenId,selectedItemId}:Props){
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [reorder,setReorder]=useState<Row[]>([]);
 const [expiry,setExpiry]=useState<Row[]>([]);
 const [pending,setPending]=useState<Row[]>([]);
 const [returns,setReturns]=useState<Row[]>([]);
 const [review,setReview]=useState<Row[]>([]);
 const [note,setNote]=useState<{referenceCode:string;totalQuantity:number;provenance:string;lines:Row[]}|null>(null);
 const [v,setV]=useState<Record<string,string>>({});
 const set=(k:string)=>(e:{target:{value:string}})=>setV(o=>({...o,[k]:e.target.value}));
 const run=async(op:()=>Promise<unknown>,ok:string)=>{
  setBusy(true);setNotice("");
  try{await op();setNotice(ok);}catch(e){setNotice("Request not completed: "+friendly(e));}finally{setBusy(false);}
 };
 const loadReports=useCallback(async()=>{
  const [r,x]=await Promise.all([call<Row[]>("M22/stores/reports/reorder?limit=100"),
   call<Row[]>("M22/stores/reports/expiry?withinDays=30&limit=100")]);
  setReorder(r);setExpiry(x);
 },[]);
 const loadPending=useCallback(async()=>{setPending(await call<Row[]>("M22/stores/adjustments?state=PENDING&limit=50"));},[]);
 useEffect(()=>{
  let live=true;
  if(screenId==="M22-S01")loadReports().catch(e=>{if(live)setNotice("Reports unavailable: "+friendly(e));});
  if(screenId==="M22-S05")loadPending().catch(e=>{if(live)setNotice("Adjustments unavailable: "+friendly(e));});
  return ()=>{live=false;};
 },[screenId,loadReports,loadPending]);
 const field=(k:string,label:string,type="text")=><label className={styles.opsField} key={k}>
  <span>{label}</span><input name={k} type={type} value={v[k]||""} onChange={set(k)} maxLength={type==="text"?160:undefined}
   min={type==="number"?"0":undefined} autoComplete="off"/></label>;
 const need=!selectedItemId?<p className={styles.caption}>Select a stock item above first. / Sélectionnez d&apos;abord un article.</p>:null;
 const uuid=/^[0-9a-fA-F-]{36}$/;
 return <section className={styles.opsPanel} aria-labelledby="stores-controls-heading">
  <h3 id="stores-controls-heading">Stores controls · Contrôles du magasin</h3>
  <p className={styles.caption}>Non-medication stock only. Authorisation, maker-checker separation and expiry rules are enforced by the server.</p>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>

  {screenId==="M22-S01"&&<>
   <h4>Reorder watch / Réapprovisionnement</h4>
   <button type="button" disabled={busy} onClick={()=>run(loadReports,"Reports refreshed.")}>Refresh reports</button>
   <Table rows={reorder} label="Reorder report"/>
   <h4>Expired and expiring lots (30 days) / Péremption</h4>
   <Table rows={expiry} label="Expiry report"/>
   <h4>Classification review queue / File de revue de classification</h4>
   <p className={styles.caption}>Read-only. Lists items with no declared class and items whose name looks clinical. It decides nothing; a reviewer owns the stock class. / Lecture seule : aucune décision n&apos;est prise.</p>
   <button type="button" disabled={busy} onClick={()=>run(async()=>{setReview(await call<Row[]>("M22/stores/reports/classification-review?limit=100"));},"Classification review queue loaded.")}>Load review queue</button>
   <Table rows={review.map(r=>({...r,reasons:Array.isArray(r.reasons)?(r.reasons as unknown as string[]).join(", "):r.reasons,matchedTokens:Array.isArray(r.matchedTokens)?(r.matchedTokens as unknown as string[]).join(", "):r.matchedTokens}))} label="Classification review queue"/>
   {need}
   {selectedItemId&&<>
    <form onSubmit={e=>{e.preventDefault();run(()=>call("M22/stores/items/"+selectedItemId+"/lots",{method:"POST",
      body:{lot:v.lot,expiryDate:v.expiryDate||null,supplierRef:v.supplierRef||null}}),"Lot metadata recorded (set once).");}}>
     <h4>Lot expiry / Date de péremption</h4>
     <div className={styles.opsFields}>{field("lot","Lot")}{field("expiryDate","Expiry date (YYYY-MM-DD)")}{field("supplierRef","Supplier reference")}</div>
     <button type="submit" disabled={busy||!v.lot}>Record lot</button>
    </form>
    <form onSubmit={e=>{e.preventDefault();run(()=>call("M22/stores/items/"+selectedItemId+"/reorder-level",{method:"POST",
      body:{reorderPoint:Number(v.reorderPoint),reorderQuantity:Number(v.reorderQuantity),
       maxLevel:v.maxLevel?Number(v.maxLevel):null,expectedVersion:v.reorderVersion?Number(v.reorderVersion):null}}).then(loadReports),"Reorder level saved.");}}>
     <h4>Reorder level / Seuil</h4>
     <div className={styles.opsFields}>{field("reorderPoint","Reorder point","number")}{field("reorderQuantity","Reorder quantity","number")}
      {field("maxLevel","Maximum level (optional)","number")}{field("reorderVersion","Current version (blank when new)","number")}</div>
     <button type="submit" disabled={busy||!v.reorderPoint||!v.reorderQuantity}>Save reorder level</button>
    </form></>}
  </>}

  {screenId==="M22-S03"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    setNote(await call("M22/stores/issue-notes/"+encodeURIComponent(v.issueRef||"")));},"Issue note loaded.");}}>
   <h4>Stock issue note / Bon de sortie</h4>
   <div className={styles.opsFields}>{field("issueRef","Issue reference")}</div>
   <button type="submit" disabled={busy||!v.issueRef}>Load issue note</button>
   {note&&<div aria-label="Stock issue note">
    <p><strong>Reference:</strong> {note.referenceCode} · <strong>Total:</strong> {note.totalQuantity}</p>
    <Table rows={note.lines} label="Issue note lines"/>
    <h4>Record destination unit / Unité destinataire</h4>
    <div className={styles.opsFields}>{field("movementId","Issue line movement ID")}{field("unitRef","Destination unit")}</div>
    <button type="button" disabled={busy||!uuid.test(v.movementId||"")||!v.unitRef} onClick={()=>run(()=>call("M22/stores/movements/"+v.movementId+"/custody",{method:"POST",
      body:{unitRef:v.unitRef,conditionCode:null,note:null,commandId:crypto.randomUUID()}}),"Destination recorded.")}>Record destination</button>
    <p className={styles.caption}>{note.provenance}</p>
    <p>Received by (name, signature, date): ______________________</p>
    <button type="button" onClick={()=>window.print()}>Print issue note</button>
   </div>}
  </form>}

  {screenId==="M22-S04"&&<form onSubmit={e=>{e.preventDefault();run(()=>call("M22/stores/items/"+selectedItemId+"/transfers",{method:"POST",
    body:{lot:v.lot,fromBin:v.fromBin,toBin:v.toBin,quantity:Number(v.quantity),referenceCode:v.referenceCode,commandId:crypto.randomUUID()}}),
    "Transfer recorded atomically in both bins.");}}>
   <h4>Bin transfer / Transfert entre emplacements</h4>{need}
   <div className={styles.opsFields}>{field("lot","Lot")}{field("fromBin","From bin")}{field("toBin","To bin")}{field("quantity","Quantity","number")}{field("referenceCode","Reference")}</div>
   <button type="submit" disabled={busy||!selectedItemId||!v.lot||!v.fromBin||!v.toBin||!(Number(v.quantity)>0)||!v.referenceCode}>Record transfer</button>
  </form>}
  {screenId==="M22-S04"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{setReturns(await call<Row[]>("M22/stores/reports/returns-review?limit=100"));
    },"Returns needing review loaded.");}}>
   <h4>Return condition and custody / Condition du retour</h4>
   <div className={styles.opsFields}>{field("rMovementId","Return movement ID")}{field("rUnit","Returning unit")}
    <label className={styles.opsField}><span>Condition / État</span><select name="rCond" value={v.rCond||""} onChange={e=>setV(o=>({...o,rCond:e.target.value}))}>
     <option value="">Select</option>{["SERVICEABLE","DAMAGED","EXPIRED","OPENED_OR_USED","QUARANTINE_REVIEW"].map(c=><option key={c} value={c}>{c.replaceAll("_"," ")}</option>)}</select></label></div>
   <button type="button" disabled={busy||!uuid.test(v.rMovementId||"")||!v.rUnit||!v.rCond} onClick={()=>run(()=>call("M22/stores/movements/"+v.rMovementId+"/custody",{method:"POST",
     body:{unitRef:v.rUnit,conditionCode:v.rCond,note:null,commandId:crypto.randomUUID()}}),"Return condition recorded; non-serviceable returns need review.")}>Record return condition</button>
   <button type="submit" disabled={busy}>List returns needing review</button>
   <Table rows={returns} label="Returns needing review"/>
  </form>}

  {screenId==="M22-S05"&&<>
   <form onSubmit={e=>{e.preventDefault();run(async()=>{
     const c=await call<{countId:string;variance:number}>("integrations/M22/stock-counts/"+selectedItemId,{method:"POST",
      body:{lot:v.lot,bin:v.bin,countedOnHand:Number(v.counted),commandId:crypto.randomUUID()}});
     setV(o=>({...o,countId:c.countId}));},"Count captured. A different reviewer must review it; stock is unchanged.");}}>
    <h4>1 · Capture count / Saisir le comptage</h4>{need}
    <div className={styles.opsFields}>{field("lot","Lot")}{field("bin","Bin")}{field("counted","Counted on hand","number")}</div>
    <button type="submit" disabled={busy||!selectedItemId||!v.lot||!v.bin||v.counted===undefined||v.counted===""}>Capture count</button>
   </form>
   <form onSubmit={e=>{e.preventDefault();run(()=>call("integrations/M22/stock-counts/"+v.countId+"/review",{method:"POST",body:{accept:true}}),
     "Count reviewed (variance recorded, stock unchanged).");}}>
    <h4>2 · Review count (independent reviewer) / Revue</h4>
    <div className={styles.opsFields}>{field("countId","Count id")}</div>
    <button type="submit" disabled={busy||!uuid.test(v.countId||"")}>Accept count review</button>
   </form>
   <form onSubmit={e=>{e.preventDefault();run(async()=>{
     const body={reasonCode:v.reason,narrative:v.narrative,commandId:crypto.randomUUID()};
     await call("M22/stores/stock-counts/"+v.countId+"/adjustment",{method:"POST",body});await loadPending();},
     "Adjustment requested. Stock changes only after independent approval.");}}>
    <h4>3 · Request adjustment from reviewed count / Demande d&apos;ajustement</h4>
    <label className={styles.opsField}><span>Reason</span><select value={v.reason||""} onChange={set("reason")}>
     <option value="">Select a reason</option>{REASONS.map(r=><option key={r}>{r}</option>)}</select></label>
    <div className={styles.opsFields}>{field("narrative","Narrative (min 5 characters)")}</div>
    <button type="submit" disabled={busy||!uuid.test(v.countId||"")||!v.reason||(v.narrative||"").trim().length<5}>Request adjustment</button>
   </form>
   <h4>4 · Pending adjustments (approver) / Approbation</h4>
   <button type="button" disabled={busy} onClick={()=>run(loadPending,"Pending list refreshed.")}>Refresh</button>
   <Table rows={pending} label="Pending adjustments"/>
   <form onSubmit={e=>{e.preventDefault();}}>
    <div className={styles.opsFields}>{field("adjustmentId","Adjustment id")}</div>
    <button type="button" disabled={busy||!uuid.test(v.adjustmentId||"")} onClick={()=>run(async()=>{
      await call("M22/stores/adjustments/"+v.adjustmentId+"/decision",{method:"POST",body:{accept:true}});await loadPending();},"Adjustment approved and applied to the ledger.")}>Approve adjustment</button>
    <button type="button" disabled={busy||!uuid.test(v.adjustmentId||"")} onClick={()=>run(async()=>{
      await call("M22/stores/adjustments/"+v.adjustmentId+"/decision",{method:"POST",body:{accept:false}});await loadPending();},"Adjustment rejected; stock unchanged.")}>Reject adjustment</button>
   </form>
  </>}
 </section>;
}
