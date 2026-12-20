"use client";
/**
 * The drawn Reagents & Inventory and Reports pages (6-laboratory.html).
 * Reagents: the laboratory-marked lots of the hospital stores (M22 expiry and reorder reports through the
 * operations proxy the stock office uses), bounded by the drawn Stock count (a count captured in the stores,
 * reviewed there), Receive delivery (a lot recorded in the stores) and Discard (a zero count plus an
 * expired-write-off adjustment proposed to the stores). No parallel laboratory stock is invented.
 * Reports: the ten drawn reports from the laboratory aggregates (reports/today|week|month), printed on the
 * universal letterhead like the bench worklist and exported as CSV from the same read. Money stays in billing:
 * its report carries the verified-test counts and says amounts are not in the laboratory service.
 */
import {useCallback,useEffect,useState} from "react";
import {createPortal} from "react-dom";
import Link from "next/link";
import {ClipboardCheck,Download,PackagePlus,Printer,Send,Trash2} from "lucide-react";
import {useLab,useTestNames,rows,s,when,type Row} from "../lab-kit";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {useStaffNames} from "../../notes/use-staff-names";
import {plainCode} from "../lab-text";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {call} from "../../../lib/facility-configuration/api";
import {call as billingCall} from "../../../lib/billing-and-cashier/client";
import {uuidV4} from "../../../lib/uuid";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../../print/Letterhead";
import type {LabPageText} from "../lab-pages-text";
import {DrawnRow,DrawnTable,EmptyLine,Tiles,minutes,num,useLabStock,type StockLot} from "../lab-drawn-bits";
import {pages as css} from "../lab-classes";
import {LabPaperPreview} from "../LabPaperPreview";
import "../lab-print.css";
import {printWithRelease} from "../../print/print-release";

/** The real stock-request system (M22 department requests), where a laboratory request is made and followed. */
const STOCK_NEW="/workforce/stock-requests/new";

const statusOf=(lot:StockLot,t:LabPageText):[string,string]=>{
 if(lot.statusWord==="EXPIRED")return [css.bad,t.rgStatusExpired];
 if(lot.statusWord==="EXPIRING")return [css.warn,t.rgStatusExpiring];
 if(lot.low)return [css.warn,t.rgStatusLow];
 return [css.ok,t.rgStatusOk];
};
type FormKind="count"|"receive"|"discard"|null;
export function Reagents({t}:{t:LabPageText}){
 const {lang,t:lt}=useLab();
 const stock=useLabStock();
 const [form,setForm]=useState<FormKind>(null),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[done,setDone]=useState(false);
 const [lotKey,setLotKey]=useState(""),[counted,setCounted]=useState("");
 const [itemId,setItemId]=useState(""),[lotNumber,setLotNumber]=useState(""),[expiry,setExpiry]=useState(""),[supplier,setSupplier]=useState("");
 const [reason,setReason]=useState(""),[witness,setWitness]=useState("");
 const lots=stock.lots??[];
 const items=(stock.items??[]).filter(r=>["LAB","REAGENT","ANALYS","TEST","STRIP","TUBE","CULTURE"].some(m=>s((r.fields as Row)?.sku).toUpperCase().includes(m)||s((r.fields as Row)?.title).toUpperCase().includes(m)));
 const picked=lots.find(l=>lotKey===l.itemId+"|"+l.lot+"|"+l.bin);
 const open=(kind:FormKind,key="")=>{setForm(kind);setLotKey(key);setErr("");setDone(false);setCounted("");setReason("");setWitness("");};
 const fail=()=>setErr(t.rgErrOps);
 const submitCount=async()=>{
  if(!picked||!/^\d+$/.test(counted.trim())){setErr(t.rgCounted);return;}
  setBusy(true);setErr("");
  try{
   await call("integrations/M22/stock-counts/"+picked.itemId,{method:"POST",body:{lot:picked.lot,bin:picked.bin,countedOnHand:Number(counted.trim()),commandId:uuidV4()}});
   setDone(true);setForm(null);stock.reload();
  }catch{fail();}finally{setBusy(false);}
 };
 const submitReceive=async()=>{
  if(!itemId||!lotNumber.trim()){setErr(t.rgLotNumber);return;}
  setBusy(true);setErr("");
  try{
   await call("M22/stores/items/"+itemId+"/lots",{method:"POST",body:{lot:lotNumber.trim(),expiryDate:expiry||null,supplierRef:supplier.trim()||null}});
   setDone(true);setForm(null);stock.reload();
  }catch{fail();}finally{setBusy(false);}
 };
 const submitDiscard=async()=>{
  if(!picked||!reason.trim()||!witness.trim()){setErr(t.rgReason);return;}
  setBusy(true);setErr("");
  try{
   await call("integrations/M22/stock-counts/"+picked.itemId,{method:"POST",body:{lot:picked.lot,bin:picked.bin,countedOnHand:0,commandId:uuidV4()}});
   const counts=await call<Row[]>("M22/stores/stock-counts?limit=50");
   const mine=rows(counts).filter(c=>s(c.itemId)===picked.itemId&&s(c.lot)===picked.lot&&s(c.bin)===picked.bin&&s(c.state)==="PENDING")
    .sort((a,b)=>s(b.countedAt??b.createdAt).localeCompare(s(a.countedAt??a.createdAt)))[0];
   if(!mine){setErr(t.rgErrOps+" "+t.rgCountNote);return;}
   await call("M22/stores/stock-counts/"+s(mine.countId)+"/adjustment",{method:"POST",
    body:{reasonCode:"EXPIRED_WRITE_OFF",narrative:(reason.trim()+" — "+witness.trim()).slice(0,500),commandId:uuidV4()}});
   setDone(true);setForm(null);stock.reload();
  }catch{fail();}finally{setBusy(false);}
 };
 const input=(id:string,label:string,value:string,onChange:(e:{target:{value:string}})=>void,extra:Record<string,unknown>={})=>
  <div key={id}><label htmlFor={id}>{label}</label><input id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/></div>;
 const lotSelect=(id:string)=> <div><label htmlFor={id}>{t.rgLot}</label>
  <select id={id} className={css.input} value={lotKey} onChange={e=>setLotKey(e.target.value)}>
   <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>
   {lots.map(l=><option key={l.itemId+l.lot+l.bin} value={l.itemId+"|"+l.lot+"|"+l.bin}>{l.title} · {l.lot} · {l.bin} · {l.onHand}</option>)}
  </select></div>;
 return <div className={css.page}>
  <div className={css.bar}>
   <button type="button" className={css.chip} disabled={busy||!lots.length} onClick={()=>open("count",lotKey)}><ClipboardCheck aria-hidden="true"/>{t.stockCount}</button>
   <button type="button" className={css.chip} disabled={busy} onClick={()=>open("receive")}><PackagePlus aria-hidden="true"/>{t.receiveDelivery}</button>
   <span className={css.spacer}/>
   <Link className={css.chip+" "+css.chipPrimary} href={STOCK_NEW}><Send aria-hidden="true"/>{t.requestFromStore}</Link>
  </div>
  <p className={css.hint}>{t.rgMarkerNote}</p>
  {done&&<p className={css.okNote} role="status">{lt.saved}</p>}
  {form==="count"&&<div className={css.formBox} aria-label={t.rgCountTitle}>
   <h3 className={css.secTitle}>{t.rgCountTitle}</h3>
   <div className={css.formGrid}>{lotSelect("rg-count-lot")}{input("rg-counted",t.rgCounted,counted,e=>setCounted(e.target.value),{type:"number",min:0,inputMode:"numeric"})}</div>
   <p className={css.hint}>{t.rgCountNote}</p>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy||!picked} onClick={()=>void submitCount()}><ClipboardCheck aria-hidden="true"/>{t.rgCountSave}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setForm(null)}>{t.cancel}</button></div>
  </div>}
  {form==="receive"&&<div className={css.formBox} aria-label={t.rgReceiveTitle}>
   <h3 className={css.secTitle}>{t.rgReceiveTitle}</h3>
   <div className={css.formGrid}>
    <div><label htmlFor="rg-item">{t.cols.test}</label>
     <select id="rg-item" className={css.input} value={itemId} onChange={e=>setItemId(e.target.value)}>
      <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>
      {items.map(r=><option key={s(r.id)} value={s(r.id)}>{s((r.fields as Row)?.title)} · {s((r.fields as Row)?.sku)}</option>)}
     </select></div>
    {input("rg-lotno",t.rgLotNumber,lotNumber,e=>setLotNumber(e.target.value))}
    {input("rg-exp",t.rgExpiryDate,expiry,e=>setExpiry(e.target.value),{type:"date"})}
    {input("rg-sup",t.rgSupplier,supplier,e=>setSupplier(e.target.value))}
   </div>
   <p className={css.hint}>{t.rgReceiveNote}</p>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy||!itemId} onClick={()=>void submitReceive()}><PackagePlus aria-hidden="true"/>{t.receiveDelivery}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setForm(null)}>{t.cancel}</button></div>
  </div>}
  {form==="discard"&&picked&&<div className={css.formBox} aria-label={t.rgDiscardTitle}>
   <h3 className={css.secTitle}>{t.rgDiscardTitle}</h3>
   <p className={css.hint}><b>{picked.title} · {t.rgLot} {picked.lot} · {t.rgExpiry} {picked.expiryDate||"—"}</b></p>
   <div className={css.formGrid}>
    {input("rg-why",t.rgReason,reason,e=>setReason(e.target.value))}
    {input("rg-wit",t.rgWitness,witness,e=>setWitness(e.target.value))}
   </div>
   <p className={css.hint}>{t.rgDiscardNote}</p>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void submitDiscard()}><Trash2 aria-hidden="true"/>{t.rgDiscardSave}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setForm(null)}>{t.cancel}</button></div>
  </div>}
  {!stock.lots?<EmptyLine>{stock.failed?lt.listFailedTitle:lt.loading}</EmptyLine>
   :lots.length?<div>{lots.map(l=>{
    const [tone,word]=statusOf(l,t),key=l.itemId+"|"+l.lot+"|"+l.bin;
    return <DrawnRow key={key} c="1fr 120px 130px 110px 130px 150px" children={[
     <b key="n">{l.title}<small>{l.sku} · {l.bin}{l.unit?" · "+l.unit:""}</small></b>,
     <span key="l">{t.rgLot} {l.lot}</span>,
     <span key="q">{t.rgQty} {l.onHand}</span>,
     <span key="s" className={css.pill+" "+tone}>{word}</span>,
     <span key="e">{t.rgExpiry} {l.expiryDate||"—"}</span>,
     l.statusWord==="EXPIRED"
      ?<button key="a" type="button" className={css.chip} disabled={busy} onClick={()=>open("discard",key)}><Trash2 aria-hidden="true"/>{t.rgDiscard}</button>
      :<Link key="a" className={css.chip} href={STOCK_NEW}><Send aria-hidden="true"/>{t.rgRequestMore}</Link>]} />;
   })}</div>
   :<EmptyLine>{stock.failed?lt.listFailedTitle:t.rgNoStock}</EmptyLine>}
  {stock.failed&&stock.lots&&<EmptyLine>{lt.refreshFailed}</EmptyLine>}
 </div>;
}

// ---------------- Reports ----------------
type ReportTable={head:string[];rows:string[][];note?:string};
export function Reports({t}:{t:LabPageText}){
 const {lang,get,t:lt}=useLab();
 const facility=useFacilityProfile() as {name?:string|null};
 const [period,setPeriod]=useState<"today"|"week"|"month">("today");
 const [report,setReport]=useState(0);
 const [section,setSection]=useState("");
 const [data,setData]=useState<Row|null>(null),[failed,setFailed]=useState(false);
 const [printedAt,setPrintedAt]=useState(""),[previewAt,setPreviewAt]=useState("");
 const model=usePrintLetterhead(lang);
 const testNames=useTestNames();
 const stock=useLabStock();
 const load=useCallback(async()=>{
  const r=await get<Row>("reports/"+period,true);
  if(r&&typeof r==="object"){setData(r);setFailed(false);}else{setData(null);setFailed(true);}
 },[get,period]);
 useEffect(()=>{void load();},[load]);
 // Money (drawn Tests billed, Paid, Free programmes): billing's own narrow read GET lab-money for the same window as the laboratory figures.
 const [money,setMoney]=useState<Row[]|null|"refused">(null);
 useEffect(()=>{
  const from=s(data?.periodStart),to=s(data?.periodEnd);if(report!==9||!from||!to)return;let live=true;
  void billingCall<Row[]>("GET","lab-money",{query:{from,to}}).then(r=>{if(live)setMoney(r.ok&&Array.isArray(r.data)?r.data:"refused");});
  return()=>{live=false;};
 },[report,data]);
 const amount=(minor:unknown,cur:unknown)=>{const m=Number(minor),c=s(cur);if(!Number.isFinite(m))return "—";let dp=0;try{dp=new Intl.NumberFormat("en",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits??0;}catch{dp=0;}
  return (m/10**dp).toLocaleString(undefined,{minimumFractionDigits:dp,maximumFractionDigits:dp})+" "+c;};
 useEffect(()=>{
  if(!printedAt)return;
  document.body.dataset.labPrint="reports";
  const done=()=>{delete document.body.dataset.labPrint;setPrintedAt("");};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>void printWithRelease({documentKind:"LAB_STOCK_REPORT",documentRef:""}));
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.labPrint;};
 },[printedAt]);
 const totals=(data?.totals??{}) as Row;
 const byTest=rows(data?.byTest);
 const byType=rows(data?.bySpecimenType);
 const patientIds=[...rows(data?.rejected),...rows(data?.critical),...rows(data?.pending)].map(r=>s(r.patientId));
 const patient=usePatientNames(patientIds);
 const staff=useStaffNames();
 const staffName=(id:unknown)=>staff.people.find(p=>p.practitionerId.toLowerCase()===s(id).toLowerCase())?.displayName??"—";
 const statTarget=Number(data?.statTurnaroundMinutes);
 const build=():ReportTable=>{
  switch(report){
   case 0:{
    const total=Number(totals.requested)||0;
    const list=byType.filter(r=>!section||s(r.specimenTypeCode)===section);
    return {note:t.repSectionNote,head:[t.repSpecimenType,t.repRequested,t.repReceived,t.repRejected,t.repMedian,t.repShare],
     rows:list.map(r=>[plainCode(s(r.specimenTypeCode),lang)||"—",num(r.requested),num(r.received),num(r.rejected),minutes(r.medianReceiptToReleaseMinutes,lang),total?Math.round(Number(r.requested)/total*100)+" %":"—"])};}
   case 1:return {head:[t.cols.test,t.repOrdered,t.repEntered,t.repVerified,t.repAbnormal,lt.flags.CRITICAL,t.repNotDone],
    rows:byTest.map(r=>[testNames(r.testCode),num(r.ordered),num(r.entered),num(r.verified),num(r.abnormal),num(r.critical),num(r.notDone)])};
   case 2:return {head:[t.repPriority,t.repOrdered,t.repStageReqCollect,t.repStageCollectReceive,t.repStageReceiveResult,t.repStageResultVerify,t.repStageVerifyRelease,t.repStageTotal,t.repWithinTarget],
    rows:rows(data?.timeByPriority).map(r=>[plainCode(s(r.priority),lang),num(r.orders),minutes(r.requestToCollectMinutes,lang),minutes(r.collectToReceiveMinutes,lang),minutes(r.receiveToResultMinutes,lang),minutes(r.resultToVerifyMinutes,lang),minutes(r.verifyToReleaseMinutes,lang),minutes(r.totalMinutes,lang),r.withinTargetPct==null?"—":num(r.withinTargetPct)+" %"])};
   case 3:return {head:[t.repTime,lt.accession,t.repSpecimenType,t.repReason,t.repPatient,t.repRejectedBy,t.repCollectedAgain],
    rows:rows(data?.rejected).map(r=>[when(r.rejectedAt),s(r.accessionNo)||"—",plainCode(s(r.specimenTypeCode),lang)||"—",plainCode(s(r.reasonCode),lang)||"—",patient(r.patientId),staffName(r.rejectedBy),r.recollectedAt?when(r.recollectedAt):"—"])};
   case 4:return {head:[t.repTime,t.repPatient,t.cols.test,t.resultCols.result,t.repDoctorReached,t.repAttempts,t.repReadBack,t.repAckTime,t.repEscalated],
    rows:rows(data?.critical).map(r=>{
     const ack=r.acknowledgedAt&&r.criticalAt?minutes((Date.parse(s(r.acknowledgedAt))-Date.parse(s(r.criticalAt)))/60000,lang):"—";
     return [when(r.criticalAt),patient(r.patientId),testNames(r.testCode),
      [plainCode(s(r.analyteCode),lang),s(r.valueNumeric)||s(r.valueText),s(r.unit),plainCode(s(r.interpretation),lang)].filter(Boolean).join(" "),
      r.readBackConfirmed===true?t.repYes:t.repNo,num(r.attempts),r.readBackConfirmed===true?t.repYes:t.repNo,ack,r.escalatedAt?when(r.escalatedAt):"—"];})};
   case 5:{
    const now=Date.now();
    return {head:[lt.accession,t.repPatient,t.repTests,t.repPriority,t.repStep,t.repWaitingSince+" ("+t.repLateSamples+")"],
     rows:rows(data?.pending).map(r=>{
      const late=s(r.priority)==="STAT"&&Number.isFinite(statTarget)&&Date.parse(s(r.requestedAt))<now-statTarget*60000;
      return [s(r.accessionNo)||"—",patient(r.patientId),testNames(r.testCodes),s(r.priority)==="STAT"?"STAT":plainCode(s(r.priority),lang),
       t.steps[s(r.status)]??plainCode(s(r.status),lang),when(r.requestedAt)+(late?" · "+t.repLateSamples:"")];})}; }
   case 6:return {head:[t.repStaff,t.repCollected,t.repReceivedStaff,t.repEntered,t.repVerified,t.repRejected,t.repCriticalCalls],
    rows:rows(data?.staff).map(r=>[staffName(r.actorId),num(r.collected),num(r.received),num(r.entered),num(r.verified),num(r.rejected),num(r.criticalCalls)])};
   case 7:{const list=rows(data?.qc);return {head:[t.repAnalyzer,t.repRuns,t.repPassed,t.repWarnings,t.repFailed,t.repActionTaken],
    rows:list.map(r=>[s(r.analyzerCode),num(r.runs),num(r.passed),num(r.warnings),num(r.failed),s(r.actionTaken)||"—"]),note:list.length?"":t.repNoQc};}
   case 8:return {note:t.repReagentNote,head:[t.repReagent,t.repOpening,t.repReceivedStock,t.repUsed,t.repDiscarded,t.repLeft,t.rgExpiry,t.repDaysLeft],
    rows:(stock.lots??[]).map(l=>[l.title,"—","—","—","—",num(l.onHand),l.expiryDate||"—",l.daysToExpiry==null?"—":String(l.daysToExpiry)])};
   default:return Array.isArray(money)
    ?{note:money.length?"":t.repMoneyNone,head:[t.cols.test,t.repTestsBilledMoney,t.repAmount,t.repPaid,t.repFreeProgrammes],
      rows:money.map(r=>[s(r.description)||s(r.chargeCode),num(r.testsBilled),amount(r.billedMinor,r.currency),amount(r.paidMinor,r.currency),num(r.freeTests)])}
    :{note:t.repMoneyNote,head:[t.cols.test,t.repTestsBilled,t.repAmount],
    rows:byTest.map(r=>[testNames(r.testCode),num(r.verified),"—"])};
  }
 };
 const table=build();
 const csv=()=>{
  const esc=(v:string)=>`"${v.replaceAll('"','""')}"`;
  const body="\uFEFF"+[table.head,...table.rows].map(r=>r.map(esc).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=`laboratory-${period}-${report+1}.csv`;a.click();URL.revokeObjectURL(url);
 };
 const sections=[...new Set(byType.map(r=>s(r.specimenTypeCode)).filter(Boolean))];
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={t.repWindow}>
   {(["today","week","month"] as const).map(p=><button key={p} type="button" className={css.chip} aria-pressed={period===p} onClick={()=>{setPeriod(p);}}>{t.periods[p]}</button>)}
   <span className={css.spacer}/>
   <button type="button" className={css.chip} disabled={!data} aria-haspopup="dialog" title={t.print} onClick={()=>setPreviewAt(new Date().toISOString())}><Printer aria-hidden="true"/>{t.pdf}</button>
   <button type="button" className={css.chip} disabled={!data} title={t.repCsv} onClick={csv}><Download aria-hidden="true"/>{t.excel}</button>
  </div>
  <div className={css.bar} role="group" aria-label={t.title.reports}>
   {t.reportNames.map((n,i)=><button key={n} type="button" className={css.chip} aria-pressed={report===i} onClick={()=>setReport(i)}>{n}</button>)}
  </div>
  {report===0&&sections.length>1&&<div className={css.bar}>
   <label htmlFor="rep-section">{t.repSection}</label>
   <select id="rep-section" className={css.input} value={section} onChange={e=>setSection(e.target.value)}>
    <option value="">{t.repAllTypes}</option>{sections.map(code=><option key={code} value={code}>{plainCode(code,lang)}</option>)}
   </select></div>}
  {!data?<EmptyLine>{failed?lt.listFailedTitle:lt.loading}</EmptyLine>
   :<>
    {report===0&&<Tiles values={[[num(totals.requested),t.reportTiles[0]],[num(totals.released),t.reportTiles[1]],[minutes(totals.medianReceiptToReleaseMinutes,lang),t.reportTiles[2]],[num(totals.rejected),t.reportTiles[3]]]} />}
    {report===0?<div>{byType.filter(r=>!section||s(r.specimenTypeCode)===section).map(r=>{
     const total=Number(totals.requested)||0,share=total?Math.round(Number(r.requested)/total*100):0;
     return <DrawnRow key={s(r.specimenTypeCode)} c="200px 1fr 70px 150px" children={[
      <b key="n">{plainCode(s(r.specimenTypeCode),lang)}</b>,
      <span key="b"><span className={css.shareBar} style={{display:"block"}}><span className={css.shareFill} style={{display:"block",width:share+"%"}}/></span></span>,
      <span key="p">{share} %</span>,
      <span key="m">{t.repMedian} {minutes(r.medianReceiptToReleaseMinutes,lang)}</span>]} />;})}</div>
    :table.rows.length?<DrawnTable label={t.reportNames[report]} head={table.head}>
     {table.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{j===0?<b>{c}</b>:c}</td>)}</tr>)}
    </DrawnTable>:<EmptyLine>{t.noRows}</EmptyLine>}
    {table.note&&<p className={css.hint}>{table.note}</p>}
    {report===9&&rows(data?.byRequestingUnit).length>0&&<DrawnTable label={t.repWhereFrom} head={[t.repWhereFrom,t.repOrdered,t.repVerified]}>
     {rows(data?.byRequestingUnit).map((r,i)=><tr key={i}><td><b>{s(r.requestingUnit)||t.repNotRecorded}</b></td><td>{num(r.orders)}</td><td>{num(r.verified)}</td></tr>)}
    </DrawnTable>}
   </>}
  <p className={css.foot}>{[facility.name,t.preparedFor,t.repPreparedBy,data?`${showTime(s(data.periodStart))} – ${showTime(s(data.periodEnd))}`:t.periods[period]].filter(Boolean).join(" · ")}</p>
  {(printedAt||previewAt)&&data&&(()=>{
   const stamp=printedAt||previewAt;
   const line=[facility.name,t.preparedFor,`${showTime(s(data.periodStart))} - ${showTime(s(data.periodEnd))}`].filter(Boolean).join(" · ");
   const grid=<><table><thead><tr>{table.head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{table.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>{table.note&&<p>{table.note}</p>}</>;
   const paper=<>
    <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/>
    <PrintTitle title={t.reportNames[report]} lang={lang} date={showTime(stamp)}/>
    <p>{line}</p>{grid}
    <PrintFooter model={model} lang={lang} printedAt={showTime(stamp)}/>
   </>;
   return <>
    {previewAt&&<LabPaperPreview title={t.reportNames[report]} lang={lang} paper={paper} onClose={()=>setPreviewAt("")} printDisabled={!!printedAt} onPrint={()=>setPrintedAt(new Date().toISOString())}
     screen={<><h3>{t.reportNames[report]}</h3><p>{line}</p>{grid}</>}/>}
    {printedAt&&typeof document!=="undefined"&&createPortal(<div className="lab-print-root" lang={lang} aria-hidden="true"><article className="lab-print-sheet mc-lh-paper">{paper}</article></div>,document.body)}
   </>;
  })()}
 </div>;
}
