"use client";
import {useCallback,useEffect,useState} from "react";
import styles from "../app/workforce/operations/operations.module.css";
import {m22RefusalMessage} from "../lib/m22-stock-class";
import {codeLabel,columnLabel,useT,type TFn} from "./OpsLang";
import {useFacilityCodes} from "../lib/settings/use-facility-codes";
import type {Lang} from "../lib/ops-lang/i18n";

/**
 * M22 stores controls inside the existing M22 workstation screens (no new route):
 * S01 reorder/expiry reports + lot expiry, S03 printable issue note, S04 bin transfer, S05 count -> variance review ->
 * reason-coded maker-checker adjustment. Every call goes through the signed-session BFF; the server decides authorisation.
 */
type Row=Record<string,string|number|boolean|null>;
type Props={screenId:string;selectedItemId:string|null};
const endpoint="/api/operations/proxy/";
const RESP_INVALID="Response unavailable or invalid.";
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
 try{value=await res.json();}catch{throw new Error(RESP_INVALID);}
 if(!res.ok){
  throw new Error(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable");
 }
 return value as T;
}
function friendly(e:unknown,t:TFn,lang:Lang){return e instanceof Error?(e.message===RESP_INVALID?t("common.responseInvalid"):(m22RefusalMessage(e.message,lang)||codeLabel(t,e.message))):t("common.requestFailed");}
const REASONS=["DAMAGED","EXPIRED_WRITE_OFF","LOST","FOUND","DATA_CORRECTION","COUNT_VARIANCE"];
function Table({rows,label}:{rows:Row[];label:string}){
 const {t}=useT();
 if(rows.length===0)return <p className={styles.caption}>{t("common.none")}</p>;
 const keys=Object.keys(rows[0]);
 return <div className={styles.opsTableWrap} role="region" aria-label={label} tabIndex={0}>
  <table className={styles.opsTable}><thead><tr>{keys.map(k=><th key={k} scope="col">{columnLabel(t,k)}</th>)}</tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>{keys.map(k=><td key={k}>{r[k]===null||r[k]===undefined?"—":typeof r[k]==="boolean"?t(r[k]?"common.yes":"common.no"):String(r[k])}</td>)}</tr>)}</tbody>
  </table></div>;
}
export function StoresControlPanel({screenId,selectedItemId}:Props){
 const {lang,t}=useT();
 const reasons=useFacilityCodes("/api/operations/proxy/M22/facility-settings","adjustment_reasons",REASONS,lang,c=>codeLabel(t,c));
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
  try{await op();setNotice(ok);}catch(e){setNotice(t("stores.notCompleted",{detail:friendly(e,t,lang)}));}finally{setBusy(false);}
 };
 const loadReports=useCallback(async()=>{
  const [r,x]=await Promise.all([call<Row[]>("M22/stores/reports/reorder?limit=100"),
   call<Row[]>("M22/stores/reports/expiry?limit=100")]);
  setReorder(r);setExpiry(x);
 },[]);
 const loadPending=useCallback(async()=>{setPending(await call<Row[]>("M22/stores/adjustments?state=PENDING&limit=50"));},[]);
 useEffect(()=>{
  let live=true;
  if(screenId==="M22-S01")loadReports().catch(e=>{if(live)setNotice(t("stores.reportsUnavailable",{detail:friendly(e,t,lang)}));});
  if(screenId==="M22-S05")loadPending().catch(e=>{if(live)setNotice(t("stores.adjUnavailable",{detail:friendly(e,t,lang)}));});
  return ()=>{live=false;};
 },[screenId,loadReports,loadPending]);
 const field=(k:string,label:string,type="text")=><label className={styles.opsField} key={k}>
  <span>{label}</span><input name={k} type={type} value={v[k]||""} onChange={set(k)} maxLength={type==="text"?160:undefined}
   min={type==="number"?"0":undefined} autoComplete="off"/></label>;
 const need=!selectedItemId?<p className={styles.caption}>{t("stores.selectItem")}</p>:null;
 const uuid=/^[0-9a-fA-F-]{36}$/;
 return <section className={styles.opsPanel} aria-labelledby="stores-controls-heading">
  <h3 id="stores-controls-heading">{t("stores.title")}</h3>
  <p className={styles.caption}>{t("stores.intro")}</p>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>

  {screenId==="M22-S01"&&<>
   <h4>{t("stores.reorderWatch")}</h4>
   <button type="button" disabled={busy} onClick={()=>run(loadReports,t("stores.reportsRefreshed"))}>{t("stores.refreshReports")}</button>
   <Table rows={reorder} label={t("stores.lblReorder")}/>
   <h4>{t("stores.expiredAndExpiringLots30")}</h4>
   <Table rows={expiry} label={t("stores.lblExpiry")}/>
   <h4>{t("stores.classificationReviewQueue")}</h4>
   <p className={styles.caption}>{t("stores.classificationReviewNote")}</p>
   <button type="button" disabled={busy} onClick={()=>run(async()=>{setReview(await call<Row[]>("M22/stores/reports/classification-review?limit=100"));},t("stores.classificationReviewLoaded"))}>{t("stores.loadReviewQueue")}</button>
   <Table rows={review.map(r=>({...r,reasons:Array.isArray(r.reasons)?(r.reasons as unknown as string[]).join(", "):r.reasons,matchedTokens:Array.isArray(r.matchedTokens)?(r.matchedTokens as unknown as string[]).join(", "):r.matchedTokens}))} label={t("stores.classificationReviewQueue")}/>
   {need}
   {selectedItemId&&<>
    <form onSubmit={e=>{e.preventDefault();run(()=>call("M22/stores/items/"+selectedItemId+"/lots",{method:"POST",
      body:{lot:v.lot,expiryDate:v.expiryDate||null,supplierRef:v.supplierRef||null}}),t("stores.lotRecorded"));}}>
     <h4>{t("stores.lotExpiry")}</h4>
     <div className={styles.opsFields}>{field("lot",t("stores.lot"))}{field("expiryDate",t("stores.expiryDate"))}{field("supplierRef",t("stores.supplierRef"))}</div>
     <button type="submit" disabled={busy||!v.lot}>{t("stores.recordLot")}</button>
    </form>
    <form onSubmit={e=>{e.preventDefault();run(()=>call("M22/stores/items/"+selectedItemId+"/reorder-level",{method:"POST",
      body:{reorderPoint:Number(v.reorderPoint),reorderQuantity:Number(v.reorderQuantity),
       maxLevel:v.maxLevel?Number(v.maxLevel):null,expectedVersion:v.reorderVersion?Number(v.reorderVersion):null}}).then(loadReports),t("stores.reorderSaved"));}}>
     <h4>{t("stores.reorderLevel")}</h4>
     <div className={styles.opsFields}>{field("reorderPoint",t("stores.reorderPoint"),"number")}{field("reorderQuantity",t("stores.reorderQty"),"number")}
      {field("maxLevel",t("stores.maxLevel"),"number")}{field("reorderVersion",t("stores.currentVersion"),"number")}</div>
     <button type="submit" disabled={busy||!v.reorderPoint||!v.reorderQuantity}>{t("stores.saveReorder")}</button>
    </form></>}
  </>}

  {screenId==="M22-S03"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    setNote(await call("M22/stores/issue-notes/"+encodeURIComponent(v.issueRef||"")));},t("stores.noteLoaded"));}}>
   <h4>{t("stores.stockIssueNote")}</h4>
   <div className={styles.opsFields}>{field("issueRef",t("stores.issueRef"))}</div>
   <button type="submit" disabled={busy||!v.issueRef}>{t("stores.loadNote")}</button>
   {note&&<div aria-label={t("stores.lblIssueNote")}>
    <p><strong>{t("stores.reference")}</strong> {note.referenceCode} · <strong>{t("stores.total")}</strong> {note.totalQuantity}</p>
    <Table rows={note.lines} label={t("stores.lblNoteLines")}/>
    <h4>{t("stores.recordDestinationUnit")}</h4>
    <div className={styles.opsFields}>{field("movementId",t("stores.movementId"))}{field("unitRef",t("stores.destUnit"))}</div>
    <button type="button" disabled={busy||!uuid.test(v.movementId||"")||!v.unitRef} onClick={()=>run(()=>call("M22/stores/movements/"+v.movementId+"/custody",{method:"POST",
      body:{unitRef:v.unitRef,conditionCode:null,note:null,commandId:crypto.randomUUID()}}),t("stores.destRecorded"))}>{t("stores.recordDest")}</button>
    <p className={styles.caption}>{note.provenance}</p>
    <p>{t("stores.receivedBy")} ______________________</p>
    <button type="button" onClick={()=>window.print()}>{t("stores.printNote")}</button>
   </div>}
  </form>}

  {screenId==="M22-S04"&&<form onSubmit={e=>{e.preventDefault();run(()=>call("M22/stores/items/"+selectedItemId+"/transfers",{method:"POST",
    body:{lot:v.lot,fromBin:v.fromBin,toBin:v.toBin,quantity:Number(v.quantity),referenceCode:v.referenceCode,commandId:crypto.randomUUID()}}),
    t("stores.transferRecorded"));}}>
   <h4>{t("stores.binTransfer")}</h4>{need}
   <div className={styles.opsFields}>{field("lot",t("stores.lot"))}{field("fromBin",t("stores.fromBin"))}{field("toBin",t("stores.toBin"))}{field("quantity",t("stores.quantity"),"number")}{field("referenceCode",t("stores.reference2"))}</div>
   <button type="submit" disabled={busy||!selectedItemId||!v.lot||!v.fromBin||!v.toBin||!(Number(v.quantity)>0)||!v.referenceCode}>{t("stores.recordTransfer")}</button>
  </form>}
  {screenId==="M22-S04"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{setReturns(await call<Row[]>("M22/stores/reports/returns-review?limit=100"));
    },t("stores.returnsLoaded"));}}>
   <h4>{t("stores.returnConditionAndCustody")}</h4>
   <div className={styles.opsFields}>{field("rMovementId",t("stores.returnMovementId"))}{field("rUnit",t("stores.returningUnit"))}
    <label className={styles.opsField}><span>{t("stores.condition")}</span><select name="rCond" value={v.rCond||""} onChange={e=>setV(o=>({...o,rCond:e.target.value}))}>
     <option value="">{t("stores.select")}</option>{["SERVICEABLE","DAMAGED","EXPIRED","RECALLED","OPENED_OR_USED","QUARANTINE_REVIEW"].map(c=><option key={c} value={c}>{codeLabel(t,c)}</option>)}</select></label></div>
   <button type="button" disabled={busy||!uuid.test(v.rMovementId||"")||!v.rUnit||!v.rCond} onClick={()=>run(()=>call("M22/stores/movements/"+v.rMovementId+"/custody",{method:"POST",
     body:{unitRef:v.rUnit,conditionCode:v.rCond,note:null,commandId:crypto.randomUUID()}}),t("stores.returnCondRecorded"))}>{t("stores.recordReturnCond")}</button>
   <button type="submit" disabled={busy}>{t("stores.listReturns")}</button>
   <Table rows={returns} label={t("stores.lblReturnsReview")}/>
  </form>}
  {screenId==="M22-S04"&&<form onSubmit={e=>{e.preventDefault();run(async()=>{
    await call("M22/stores/returns/"+v.rMovementId+"/disposition",{method:"POST",
     body:{outcome:v.dOutcome,referenceCode:v.dRef,narrative:v.dNarrative,commandId:crypto.randomUUID()}});
    setReturns(await call<Row[]>("M22/stores/reports/returns-review?limit=100"));},t("stores.dispositionRecorded"));}}>
   <h4>{t("stores.dispositionTitle")}</h4>
   <p className={styles.caption}>{t("stores.dispositionNote")}</p>
   <div className={styles.opsFields}>{field("rMovementId",t("stores.returnMovementId"))}
    <label className={styles.opsField}><span>{t("stores.dispositionOutcome")}</span><select name="dOutcome" value={v.dOutcome||""} onChange={set("dOutcome")}>
     <option value="">{t("stores.select")}</option>{["RESTOCK","DISPOSE","RETURN_TO_SUPPLIER"].map(c=><option key={c} value={c}>{codeLabel(t,c)}</option>)}</select></label>
    {field("dRef",t("stores.reference2"))}{field("dNarrative",t("stores.narrative"))}</div>
   <button type="submit" disabled={busy||!uuid.test(v.rMovementId||"")||!v.dOutcome||!v.dRef||(v.dNarrative||"").trim().length<5}>{t("stores.recordDisposition")}</button>
  </form>}


  {screenId==="M22-S05"&&<>
   <form onSubmit={e=>{e.preventDefault();run(async()=>{
     const c=await call<{countId:string;variance:number}>("integrations/M22/stock-counts/"+selectedItemId,{method:"POST",
      body:{lot:v.lot,bin:v.bin,countedOnHand:Number(v.counted),commandId:crypto.randomUUID()}});
     setV(o=>({...o,countId:c.countId}));},t("stores.countCaptured"));}}>
    <h4>{t("stores.step1")}</h4>{need}
    <div className={styles.opsFields}>{field("lot",t("stores.lot"))}{field("bin",t("stores.bin"))}{field("counted",t("stores.counted"),"number")}</div>
    <button type="submit" disabled={busy||!selectedItemId||!v.lot||!v.bin||v.counted===undefined||v.counted===""}>{t("stores.captureCount")}</button>
   </form>
   <form onSubmit={e=>{e.preventDefault();run(()=>call("integrations/M22/stock-counts/"+v.countId+"/review",{method:"POST",body:{accept:true}}),
     t("stores.countReviewed"));}}>
    <h4>{t("stores.step2")}</h4>
    <div className={styles.opsFields}>{field("countId",t("stores.countId"))}</div>
    <button type="submit" disabled={busy||!uuid.test(v.countId||"")}>{t("stores.acceptReview")}</button>
   </form>
   <form onSubmit={e=>{e.preventDefault();run(async()=>{
     const body={reasonCode:v.reason,narrative:v.narrative,commandId:crypto.randomUUID()};
     await call("M22/stores/stock-counts/"+v.countId+"/adjustment",{method:"POST",body});await loadPending();},
     t("stores.adjRequested"));}}>
    <h4>{t("stores.step3")}</h4>
    <label className={styles.opsField}><span>{t("stores.reason")}</span><select value={v.reason||""} onChange={set("reason")}>
     <option value="">{t("stores.selectReason")}</option>{reasons.map(r=><option key={r.code} value={r.code}>{r.label}</option>)}</select></label>
    <div className={styles.opsFields}>{field("narrative",t("stores.narrative"))}</div>
    <button type="submit" disabled={busy||!uuid.test(v.countId||"")||!v.reason||(v.narrative||"").trim().length<5}>{t("stores.requestAdj")}</button>
   </form>
   <h4>{t("stores.step4")}</h4>
   <button type="button" disabled={busy} onClick={()=>run(loadPending,t("stores.pendingRefreshed"))}>{t("common.refresh")}</button>
   <Table rows={pending} label={t("stores.lblPending")}/>
   <form onSubmit={e=>{e.preventDefault();}}>
    <div className={styles.opsFields}>{field("adjustmentId",t("stores.adjId"))}</div>
    <button type="button" disabled={busy||!uuid.test(v.adjustmentId||"")} onClick={()=>run(async()=>{
      await call("M22/stores/adjustments/"+v.adjustmentId+"/decision",{method:"POST",body:{accept:true}});await loadPending();},t("stores.adjApproved"))}>{t("stores.approveAdj")}</button>
    <button type="button" disabled={busy||!uuid.test(v.adjustmentId||"")} onClick={()=>run(async()=>{
      await call("M22/stores/adjustments/"+v.adjustmentId+"/decision",{method:"POST",body:{accept:false}});await loadPending();},t("stores.adjRejected"))}>{t("stores.rejectAdj")}</button>
   </form>
  </>}
 </section>;
}
