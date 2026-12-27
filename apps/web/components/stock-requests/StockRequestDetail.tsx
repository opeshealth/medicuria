"use client";
/**
 * One department stock request (drawn detail of the "Stock requests" page): Edit draft and Submit, Confirm receipt (a short receipt
 * needs a reason), Reorder, Print, Cancel request, the head of department's decision when that setting is on, the lines and the timeline.
 * Which actions are offered follows the server's status; the server checks every one again and its refusal is shown as it is.
 */
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,Check,ClipboardList,Pencil,Printer,RotateCcw,Send,X} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {cancelRequest,confirmReceipt,getRequestUnits,headDecision,submitRequest,type RequestUnit,type StockRequest} from "../../lib/stock-requests/api";
import {DEPT_STATUS} from "../../lib/stock-requests/labels";
import {ActionProblem,Done,LoadProblem,PageHead,PriorityPill,StatusPill,css,cx,useCommand,useDates,useStockRequest,useStockText} from "./shared";
import {StockShell} from "../stock-office/StockShell";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {DEPT_BASE} from "./StockRequestList";
import {showForm,useOpenOnce,useOpenStep} from "../stock-office/open-step";

type View="detail"|"cancel"|"receive"|"head";
const due=(l:StockRequest["lines"][number])=>Math.max(0,l.quantityIssued-l.quantityReceived);

/**
 * One request as the ward sees it: send, cancel, confirm receipt, or the decision of the head. The command id belongs to the version and the input,
 * so a repeat is the same command.
 */
export function StockRequestDetail({requestNo}:{requestNo:string}){
 const {lang,t}=useStockText();
 const {day,when}=useDates();
 const {req,load,set}=useStockRequest(requestNo);
 const {run,busy,problem}=useCommand();
 const [view,setView]=useState<View>("detail");
 const [why,setWhy]=useState("");
 const [got,setGot]=useState<Record<number,string>>({});
 const [shortReason,setShortReason]=useState("");
 const [units,setUnits]=useState<RequestUnit[]|null>(null);
 const [done,setDone]=useState<string|null>(null);
 const staff=useStaffDirectory(),me=useCurrentStaff();
 useEffect(()=>{getRequestUnits().then(setUnits,()=>setUnits([]));},[]);
 // "Confirm receipt" in a list opens the receipt here at once; a request that waits for its head opens the decision for that head.
 const openNext=useRef<()=>void>(()=>{});
 useOpenOnce(useOpenStep(),req.state==="ok"&&units!==null,()=>openNext.current());
 // The form opens inside the page: bring it into view, with the cursor in its first field.
 useEffect(()=>{if(view!=="detail")showForm(document.getElementById("sr-"+view)?.closest("section"));},[view]);

 const back=<Link className={cx("button-secondary",css.btn)} href={DEPT_BASE}><ArrowLeft aria-hidden="true"/>{t.backToRequests}</Link>;
 if(req.state!=="ok")return <StockShell>
  <PageHead icon={ClipboardList} title={requestNo}>{back}</PageHead>
  {req.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:<LoadProblem f={req.f} lang={lang} t={t} onRetry={load}/>}
 </StockShell>;
 const r=req.value;
 const unit=units?.find(u=>u.unitCode===r.unitCode);
 const isHead=!!unit?.roles.includes("HEAD");
 /** One's own request is decided by another head, unless the hospital lets one person do both; the service decides again. */
 const own=r.ownDecisionAllowed!==true&&!!me&&r.requestedBy.toLowerCase()===me.toLowerCase();
 // The service sends no names: people come from the staff directory ("raised by <person> (<job>)", as drawn); a dash when it cannot tell.
 const raiser=staff.find(r.requestedBy);
 const requester=(r.history.find(h=>h.fromStatus===null)?.actorName??raiser?.displayName??t.unknownPerson)+(raiser?.role?` (${raiser.role})`:"");
 const canCancel=["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED"].includes(r.status);
 const canReceive=(r.status==="ISSUED"||r.status==="PART_ISSUED")&&r.lines.some(l=>due(l)>0);
 const after=(out:StockRequest|null,message:string)=>{if(out){set(out);setView("detail");setWhy("");setDone(message);}};
 const openReceipt=()=>{setGot(Object.fromEntries(r.lines.map(l=>[l.lineNo,String(l.quantityIssued)])));setShortReason("");setView("receive");};
 openNext.current=()=>{if(canReceive)openReceipt();else if(r.status==="HEAD_APPROVAL"&&isHead&&!own){setWhy("");setView("head");}};

 async function submit(){after(await run("submit:"+r.version,id=>submitRequest(r.requestNo,{expectedVersion:r.version,commandId:id})),t.done.sent);}
 async function cancel(){const reason=why.trim();after(await run("cancel:"+r.version+":"+reason,id=>cancelRequest(r.requestNo,{reason,expectedVersion:r.version,commandId:id})),t.done.cancelled);}
 async function receive(){
  const lines=r.lines.filter(l=>l.quantityIssued>0).map(l=>({lineNo:l.lineNo,quantityReceived:Math.max(0,Math.trunc(Number(got[l.lineNo]??l.quantityIssued)||0))}));
  const reason=shortReason.trim()||null;
  after(await run("receipt:"+r.version+":"+JSON.stringify(lines)+":"+reason,id=>confirmReceipt(r.requestNo,{lines,shortReason:reason,expectedVersion:r.version,commandId:id})),t.done.received);
 }
 async function decide(decision:"APPROVE"|"REJECT"){
  const reason=why.trim()||null;
  after(await run("head:"+decision+":"+r.version+":"+reason,id=>headDecision(r.requestNo,{decision,reason,expectedVersion:r.version,commandId:id})),t.done.head);
 }

 return <StockShell>
  <PageHead icon={ClipboardList} title={<>{r.requestNo} <StatusPill status={r.status} lang={lang}/></>}
   sub={(unit?.[lang]??r.unitCode)+" · "+t.raisedBy(requester,when(r.createdAt))}>{back}</PageHead>
  <div className={css.bar}>
   {r.status==="DRAFT"&&<><Link className={cx("button-secondary",css.btn)} href={DEPT_BASE+"/"+r.requestNo+"/edit"} data-stock-edit><Pencil aria-hidden="true"/>{t.editDraft}</Link>
    <button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} onClick={()=>void submit()} data-stock-submit><Send aria-hidden="true"/>{t.submit}</button></>}
   {r.status==="HEAD_APPROVAL"&&isHead&&!own&&<button type="button" className={cx("button-primary",css.btn)} onClick={()=>{setWhy("");setView("head");}}><Check aria-hidden="true"/>{t.headTitle}</button>}
   {canReceive&&<button type="button" className={cx("button-primary",css.btn)} onClick={openReceipt} data-stock-receipt-open><Check aria-hidden="true"/>{t.confirmReceipt}</button>}
   <Link className={cx("button-secondary",css.btn)} href={DEPT_BASE+"/new?from="+r.requestNo}><RotateCcw aria-hidden="true"/>{t.reorder}</Link>
   <Link className={cx("button-secondary",css.btn)} href={DEPT_BASE+"/"+r.requestNo+"/print"}><Printer aria-hidden="true"/>{t.print}</Link>
   {canCancel&&<button type="button" className={cx("button-danger",css.btn)} onClick={()=>{setWhy("");setView("cancel");}}><X aria-hidden="true"/>{t.cancelRequest}</button>}
  </div>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  <Done message={done}/>
  {r.status==="HEAD_APPROVAL"&&isHead&&own&&<p className={css.note} role="status">{lang==="fr"?"Vous avez fait cette demande : une autre personne l’approuve ou la refuse.":"You made this request: another person approves or rejects it."}</p>}

  {view==="cancel"&&<section className={css.form} aria-labelledby="sr-cancel">
   <h2 id="sr-cancel">{t.cancelTitle(r.requestNo)}</h2>
   <label className={css.field}>{t.whyCancel}<textarea className={cx(css.input,css.textarea)} rows={2} maxLength={500} value={why} onChange={e=>setWhy(e.target.value)} required/></label>
   <div className={css.bar}>
    <button type="button" className={cx("button-danger",css.btn)} disabled={!!busy} onClick={()=>void cancel()}><X aria-hidden="true"/>{t.confirmCancel}</button>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("detail")}><ArrowLeft aria-hidden="true"/>{t.keep}</button>
   </div>
  </section>}

  {view==="receive"&&<section className={css.form} aria-labelledby="sr-receive">
   <h2 id="sr-receive">{t.receiptTitle}</h2><p className={css.cardLead}>{t.receiptLead}</p>
   {r.lines.filter(l=>l.quantityIssued>0).map(l=><div key={l.lineNo} className={css.item}>
    <span className={css.itemMain}><b>{l.title}</b><span className={css.cellSub}>{t.issuedNotReceived(l.quantityIssued,l.unit??"")}</span></span>
    <input className={cx(css.input,css.qty)} type="number" min={0} max={l.quantityIssued} step={1} inputMode="numeric" value={got[l.lineNo]??""}
     onChange={e=>setGot(g=>({...g,[l.lineNo]:e.target.value}))} aria-label={t.receivedOf(l.title)} data-stock-receive-qty/>
   </div>)}
   <label className={css.field}>{t.shortReason}<textarea className={cx(css.input,css.textarea)} rows={2} maxLength={500} value={shortReason} onChange={e=>setShortReason(e.target.value)} data-stock-receive-note/></label>
   <div className={css.bar}>
    <button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} onClick={()=>void receive()} data-stock-receive><Check aria-hidden="true"/>{t.recordReceipt}</button>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("detail")}><ArrowLeft aria-hidden="true"/>{t.notYetBtn}</button>
   </div>
  </section>}

  {view==="head"&&<section className={css.form} aria-labelledby="sr-head">
   <h2 id="sr-head">{t.headTitle}</h2><p className={css.cardLead}>{t.headLead}</p>
   <label className={css.field}>{t.rejectReason}<textarea className={cx(css.input,css.textarea)} rows={2} maxLength={500} value={why} onChange={e=>setWhy(e.target.value)}/></label>
   <div className={css.bar}>
    <button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} onClick={()=>void decide("APPROVE")}><Check aria-hidden="true"/>{t.headApprove}</button>
    <button type="button" className={cx("button-danger",css.btn)} disabled={!!busy} onClick={()=>void decide("REJECT")}><X aria-hidden="true"/>{t.headReject}</button>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("detail")}><ArrowLeft aria-hidden="true"/>{t.close}</button>
   </div>
  </section>}

  <section className={css.card} aria-label={t.linesTitle}>
   <div className={css.facts}>
    <span><small>{t.facts.neededBy}</small>{day(r.neededBy)}</span>
    <span><small>{t.facts.priority}</small><PriorityPill priority={r.priority} lang={lang}/></span>
    <span><small>{t.facts.reason}</small>{r.reason||"—"}</span>
    {r.rejectionReason&&<span><small>{t.kv.rejection}</small>{r.rejectionReason}</span>}
    {r.cancelReason&&<span><small>{t.kv.cancelled}</small>{r.cancelReason}</span>}
    {r.shortReason&&<span><small>{t.kv.shortReason}</small>{r.shortReason}</span>}
    {r.issueRef&&<span><small>{t.kv.issueNote}</small>{r.issueRef}</span>}
   </div>
   <div className="list-rows-wrap"><table className="list-rows" data-stock-lines>
    <caption className="visually-hidden">{t.linesTitle}</caption>
    <thead><tr>{t.lineCols.map((c,i)=><th key={c} scope="col" className={i>1?css.num:undefined}>{c}</th>)}</tr></thead>
    <tbody>{r.lines.map(l=><tr key={l.lineNo}>
     <td data-label={t.lineCols[0]} data-primary="">{l.title}<span className={css.cellSub}>{l.sku}</span></td>
     <td data-label={t.lineCols[1]}>{l.unit??"—"}</td>
     <td data-label={t.lineCols[2]} className={css.num}>{l.quantityRequested}</td>
     <td data-label={t.lineCols[3]} className={css.num}>{l.quantityApproved??"—"}</td>
     <td data-label={t.lineCols[4]} className={css.num}>{l.quantityIssued}</td>
     <td data-label={t.lineCols[5]} className={css.num}>{l.quantityReceived}</td>
    </tr>)}</tbody>
   </table></div>
  </section>

  <section className={css.card} aria-labelledby="sr-timeline">
   <h2 id="sr-timeline">{t.timeline}</h2>
   {r.history.length?<ol className={css.timeline}>{r.history.map((h,i)=><li key={i}>
    <b>{DEPT_STATUS[lang][h.toStatus]}</b><span className={css.cellSub}>{when(h.at)} · {h.actorName??staff.find(h.actorId)?.displayName??t.unknownPerson}</span>{h.note&&<p>{h.note}</p>}
   </li>)}</ol>:<p className={css.hint}>{t.noHistory}</p>}
  </section>
 </StockShell>;
}
