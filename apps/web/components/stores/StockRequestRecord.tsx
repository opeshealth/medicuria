"use client";
/**
 * Stock office record page of one department request (7-stock-office.html, page "Request"): steps, lines with what the store has
 * and the batches picked, the record, the history, and the stock office steps: approve (or reduce) per line, reject with a reason,
 * pick first-expiry-first-out from the server's suggestion, undo the pick, issue, the back-order (kept on this record, SYNC-CONTRACT),
 * and the printed requisition, pick list and issue note. Which step is offered follows the server's status; the server checks the
 * permission, the person (never the requester) and the stock again, and its refusal is shown in the one critical alert.
 */
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,Check,Circle,CircleCheck,ClipboardList,Boxes,Printer,Repeat,Truck,Undo2,X} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {approveRequest,createBackOrder,failure,getPickSuggestion,issueRequest,pickRequest,rejectRequest,undoPick,type Failure,type PickInput,type RequestStatus,type StockRequest} from "../../lib/stock-requests/api";
import {OFFICE_STATUS} from "../../lib/stock-requests/labels";
import {ActionProblem,Done,LoadProblem,PageHead,actorOf,css,cx,useCommand,useDates,useStockRequest,useStockText} from "../stock-requests/shared";
import {useCapabilities} from "../ui/ActionButton";
import {StockShell} from "../stock-office/StockShell";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {StockLinkedRecords} from "../stock-office/StockLinkedRecords";
import {rememberStockRecord,useStockUnitNames} from "../stock-office/StockOfficeShared";
import {DrawnDialog} from "../drawn-work/DrawnKit";
import {OfficePriorityTag,OfficeStatusTag,OfficeTag} from "./OfficeTags";
import {OFFICE_BASE} from "./StockRequestQueue";
import {stepHref,useOpenOnce,useOpenStep} from "../stock-office/open-step";

type View="record"|"approve"|"reject"|"pick"|"issue"|"undo";
const STEPS:RequestStatus[]=["SUBMITTED","APPROVED","PICKED","ISSUED","RECEIVED"];
const stepIndex=(s:RequestStatus)=>s==="PART_ISSUED"?3:s==="HEAD_APPROVAL"||s==="DRAFT"?-1:s==="REJECTED"||s==="CANCELLED"?0:STEPS.indexOf(s);

/** One request as the store sees it: approve, pick, issue, or a new request for the rest. */
export function StockRequestRecord({requestNo}:{requestNo:string}){
 const {lang,t}=useStockText();
 const {day,when}=useDates();
 const {req,load,set}=useStockRequest(requestNo);
 const {run,busy,problem}=useCommand();
 const [view,setView]=useState<View>("record");
 const [approved,setApproved]=useState<Record<number,string>>({});
 const [lineNotes,setLineNotes]=useState<Record<number,string>>({});
 const [note,setNote]=useState("");
 const [suggestion,setSuggestion]=useState<{state:"loading"}|{state:"ok";picks:PickInput[];qty:string[]}|{state:"failed";f:Failure}>({state:"loading"});
 const [carriedBy,setCarriedBy]=useState("");
 const [done,setDone]=useState<string|null>(null);
 const unitName=useStockUnitNames(true,lang);
 const staff=useStaffDirectory();
 // Approving is the step of the stores supervisor (m22:approve). Anybody else is told whom the request waits for, not given a button that is refused.
 const may=useCapabilities("operations",["m22:approve"]),mayApprove=may.can("m22:approve")!==false,me=useCurrentStaff();
 // "Resume" on My work comes back to the last record opened.
 useEffect(()=>rememberStockRecord(OFFICE_BASE+"/"+requestNo),[requestNo]);
 // A worded button (Approve, Pick, Issue, "Take next request") brings the person here: the form of the next step opens at once.
 const openNext=useRef<()=>void>(()=>{});
 useOpenOnce(useOpenStep(),req.state==="ok"&&may.phase!=="loading",()=>openNext.current());

 const back=<Link className={cx("button-secondary",css.btn)} href={"/workforce/stores/request-queue"}><ArrowLeft aria-hidden="true"/>{t.requestQueue}</Link>;
 if(req.state!=="ok")return <StockShell>
  <PageHead icon={ClipboardList} title={requestNo}>{back}</PageHead>
  {req.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:<LoadProblem f={req.f} lang={lang} t={t} onRetry={load}/>}
 </StockShell>;
 // The service sends no names: who asked, approved, issued and received comes from the staff directory.
 const r={...req.value,history:req.value.history.map(h=>({...h,actorName:h.actorName??staff.find(h.actorId)?.displayName??null}))};
 const after=(out:StockRequest|null,message:string)=>{if(out){set(out);setView("record");setNote("");setDone(message);}};
 const backOrder=r.lines.reduce((n,l)=>n+(!r.followedBy&&(l.quantityIssued>0||r.issueRef!==null)?Math.max(0,(l.quantityApproved??0)-l.quantityIssued):0),0);
 const lineOf=(n:number)=>r.lines.find(l=>l.lineNo===n);
 /** One's own request is decided by another person, unless the hospital lets one person do both; the service decides again. */
 const own=r.ownDecisionAllowed!==true&&!!me&&r.requestedBy.toLowerCase()===me.toLowerCase();
 const openPicks=r.picks.filter(p=>p.state!=="UNDONE");
 const requester=r.history.find(h=>h.fromStatus===null)?.actorName??t.unknownPerson;

 function openApprove(){setApproved(Object.fromEntries(r.lines.map(l=>[l.lineNo,String(l.quantityRequested)])));setLineNotes({});setNote("");setView("approve");}
 function openPick(){
  setView("pick");setSuggestion({state:"loading"});
  getPickSuggestion(r.requestNo).then(picks=>setSuggestion({state:"ok",picks,qty:picks.map(p=>String(p.quantity))}),e=>setSuggestion({state:"failed",f:failure(e)}));
 }
 openNext.current=()=>{
  if(r.status==="SUBMITTED"){if(mayApprove&&!own)openApprove();}
  else if(r.status==="APPROVED"||r.status==="PART_ISSUED")openPick();
  else if(r.status==="PICKED")openIssue();
 };
 function openIssue(){setCarriedBy("");setView("issue");}
 /** After an approval the picking list opens by itself, for a person who may pick and when there is something to pick. Otherwise the record stays. */
 function pickNext(out:StockRequest|null){
  if(out?.status!=="APPROVED")return;
  getPickSuggestion(out.requestNo).then(picks=>{if(!picks.length)return;setSuggestion({state:"ok",picks,qty:picks.map(p=>String(p.quantity))});setView(v=>v==="record"?"pick":v);},()=>{/* not this person's step */});
 }
 async function approve(){
  const lines=r.lines.map(l=>({lineNo:l.lineNo,approvedQuantity:Math.max(0,Math.trunc(Number(approved[l.lineNo]??l.quantityRequested)||0)),note:lineNotes[l.lineNo]?.trim()||null}));
  const n=note.trim()||null;
  const out=await run("approve:"+r.version+":"+JSON.stringify(lines)+n,id=>approveRequest(r.requestNo,{lines,note:n,expectedVersion:r.version,commandId:id}));
  after(out,t.done.approved);pickNext(out);
 }
 async function reject(){const reason=note.trim();after(await run("reject:"+r.version+reason,id=>rejectRequest(r.requestNo,{reason,expectedVersion:r.version,commandId:id})),t.done.rejected);}
 async function pick(){
  if(suggestion.state!=="ok")return;
  const picks=suggestion.picks.map((p,i)=>({lineNo:p.lineNo,lot:p.lot,bin:p.bin,quantity:Math.max(0,Math.trunc(Number(suggestion.qty[i])||0))})).filter(p=>p.quantity>0);
  const out=await run("pick:"+r.version+":"+JSON.stringify(picks),id=>pickRequest(r.requestNo,{picks,expectedVersion:r.version,commandId:id}));
  after(out,t.done.picked);
  if(out?.status==="PICKED")openIssue();   // the same person usually hands it over: only who carries it is left to write
 }
 async function undo(){after(await run("undo:"+r.version,id=>undoPick(r.requestNo,{expectedVersion:r.version,commandId:id})),t.done.undone);}
 /** After the receipt the rest becomes a new approved request; its own page then opens for picking. */
 async function restAsNew(){const made=await run("back:"+r.version,id=>createBackOrder(r.requestNo,{expectedVersion:r.version,commandId:id}));if(made)window.location.assign(stepHref(OFFICE_BASE+"/"+made.requestNo,"next"));}
 async function issue(){const who=carriedBy.trim();after(await run("issue:"+r.version+who,id=>issueRequest(r.requestNo,{carriedBy:who,expectedVersion:r.version,commandId:id})),t.done.issued);}

 const at=stepIndex(r.status);
 const printHref=(doc:string)=>OFFICE_BASE+"/"+r.requestNo+"/print"+(doc==="request"?"":"?doc="+doc);
 const kv:[string,string][]=[
  [t.kv.reason,r.reason||"—"],
  [t.kv.head,r.headApprovalRequired?(r.headApprovedBy?r.history.find(h=>h.fromStatus==="HEAD_APPROVAL")?.actorName??"—":"—"):t.kv.notRequired],
  [t.kv.approvedBy,r.approvalRequired?(r.approvedBy?actorOf(r,"APPROVED")??"—":"—"):t.kv.notRequired],
  [t.kv.approvalNote,r.approvalNote??"—"],
  [t.kv.issueNote,r.issueRef??"—"],
  [t.kv.issuedBy,r.issuedBy?(actorOf(r,"ISSUED")??actorOf(r,"PART_ISSUED")??"—"):"—"],
  [t.kv.carriedBy,r.carriedBy??"—"],
  [t.kv.receivedBy,r.receivedBy?(actorOf(r,"RECEIVED")??"—"):"—"],
  [t.kv.backOrder,r.followedBy??r.backOrderOf??(backOrder?String(backOrder):"—")],
  ...(r.shortReason?[[t.kv.shortReason,r.shortReason] as [string,string]]:[]),
  ...(r.rejectionReason?[[t.kv.rejection,r.rejectionReason] as [string,string]]:[]),
  ...(r.cancelReason?[[t.kv.cancelled,r.cancelReason] as [string,string]]:[]),
 ];

 // A refusal is shown inside the open pop-up, where the person is looking; on the page otherwise.
 const inDialog=<ActionProblem f={problem} lang={lang} t={t} onReload={()=>{setView("record");load();}}/>;
 // The step just done is said in the pop-up that follows it.
 const justDone=done?<p className={css.hint} role="status">{done}</p>:null;

 return <StockShell>
  <PageHead icon={ClipboardList} title={r.requestNo} sub={`${unitName(r.unitCode)} · ${requester} · ${t.neededBy.toLowerCase()} ${day(r.neededBy)}`}>
   {r.status==="SUBMITTED"&&may.phase!=="loading"&&mayApprove&&!own&&<><button type="button" className={cx("button-primary",css.btn)} onClick={openApprove}><Check aria-hidden="true"/>{t.approve}</button>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>{setNote("");setView("reject");}}><X aria-hidden="true"/>{t.reject}</button></>}
   {r.status==="APPROVED"&&<button type="button" className={cx("button-primary",css.btn)} onClick={openPick}><Boxes aria-hidden="true"/>{t.pickFefo}</button>}
   {r.status==="PICKED"&&<><button type="button" className={cx("button-primary",css.btn)} onClick={openIssue}><Truck aria-hidden="true"/>{t.issueToDept}</button>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("undo")}><Undo2 aria-hidden="true"/>{t.undoPick}</button></>}
   {r.status==="RECEIVED"&&backOrder>0&&<button type="button" className={cx("button-primary",css.btn)} disabled={busy!==null} onClick={()=>void restAsNew()}><Repeat aria-hidden="true"/>{t.createBackOrder}</button>}
   {r.status==="PART_ISSUED"&&<button type="button" className={cx("button-primary",css.btn)} onClick={openPick}><Repeat aria-hidden="true"/>{t.createBackOrder}</button>}
   <Link className={cx("button-secondary",css.btn)} href={printHref("request")}><Printer aria-hidden="true"/>{t.requisition}</Link>
   {openPicks.length>0&&<Link className={cx("button-secondary",css.btn)} href={printHref("pick")}><Printer aria-hidden="true"/>{t.pickList}</Link>}
   {r.issueRef&&<Link className={cx("button-secondary",css.btn)} href={printHref("issue")}><Printer aria-hidden="true"/>{t.issueNote}</Link>}
   {back}
  </PageHead>
  <ol className={css.steps}>{STEPS.map((s,i)=><li key={s} className={cx(css.step,i<=at&&css.stepOn)}>{i<=at?<CircleCheck aria-hidden="true"/>:<Circle aria-hidden="true"/>}{t.steps[i]}</li>)}</ol>
  {view==="record"&&<ActionProblem f={problem} lang={lang} t={t} onReload={load}/>}
  <Done message={done}/>
  {r.status==="SUBMITTED"&&mayApprove&&own&&<p className={css.note} role="status">{lang==="fr"?"Vous avez fait cette demande : une autre personne l’approuve ou la refuse.":"You made this request: another person approves or rejects it."}</p>}
  {r.status==="SUBMITTED"&&!mayApprove&&<p className={css.note} role="status">{lang==="fr"?"En attente : le responsable du magasin doit approuver cette demande avant la préparation.":"Waiting: the stores supervisor has to approve this request before it is picked."}</p>}

  {view==="approve"&&<DrawnDialog label={t.approveTitle(r.requestNo)} onClose={()=>setView("record")} wide><section className={css.form} aria-labelledby="so-approve">
   {inDialog}
   <h2 id="so-approve">{t.approveTitle(r.requestNo)}</h2><p className={css.cardLead}>{t.approveLead}</p>
   <div className={css.fields}>{r.lines.map(l=><div key={l.lineNo} className={css.wide}>
    <label className={css.field}>{t.approveLine(l.title,l.quantityRequested,l.available)}
     <input className={cx(css.input,css.qty)} type="number" min={0} max={l.quantityRequested} step={1} inputMode="numeric" value={approved[l.lineNo]??""} onChange={e=>setApproved(a=>({...a,[l.lineNo]:e.target.value}))}/></label>
    <label className={css.field}>{t.lineNote}<input className={css.input} maxLength={500} value={lineNotes[l.lineNo]??""} onChange={e=>setLineNotes(a=>({...a,[l.lineNo]:e.target.value}))}/></label>
   </div>)}
    <label className={cx(css.field,css.wide)}>{t.approveNote}<textarea className={cx(css.input,css.textarea)} rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
   </div>
   <div className={cx(css.bar,css.barEnd)}>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("record")}>{t.close}</button>
    <button type="button" className={cx("button-secondary",css.btn)} disabled={!!busy} onClick={()=>{setNote("");setView("reject");}}><X aria-hidden="true"/>{t.reject}</button>
    <button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} onClick={()=>void approve()}><Check aria-hidden="true"/>{t.approve}</button>
   </div>
  </section></DrawnDialog>}

  {view==="reject"&&<DrawnDialog label={t.rejectTitle(r.requestNo)} onClose={()=>setView("record")}><section className={css.form} aria-labelledby="so-reject">
   {inDialog}
   <h2 id="so-reject">{t.rejectTitle(r.requestNo)}</h2>
   <label className={css.field}>{t.rejectReason}<textarea className={cx(css.input,css.textarea)} rows={3} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} required/></label>
   <div className={cx(css.bar,css.barEnd)}>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("record")}>{t.close}</button>
    <button type="button" className={cx("button-danger",css.btn)} disabled={!!busy} onClick={()=>void reject()}><X aria-hidden="true"/>{t.reject}</button>
   </div>
  </section></DrawnDialog>}

  {view==="pick"&&<DrawnDialog label={t.pickTitle(r.requestNo)} onClose={()=>setView("record")} wide><section className={css.form} aria-labelledby="so-pick">
   {inDialog}{justDone}
   <h2 id="so-pick">{t.pickTitle(r.requestNo)}</h2><p className={css.cardLead}>{r.status==="PART_ISSUED"?t.backOrderLead:t.pickLead}</p>
   {suggestion.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    suggestion.state==="failed"?<LoadProblem f={suggestion.f} lang={lang} t={t} onRetry={openPick}/>:
    suggestion.picks.length===0?<p className={css.note}>{t.nothingToPick}</p>:
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t.pickTitle(r.requestNo)}</caption>
     <thead><tr>{t.pickCols.map((c,i)=><th key={c} scope="col" className={i===4?css.num:undefined}>{c}</th>)}</tr></thead>
     <tbody>{suggestion.picks.map((p,i)=><tr key={p.lineNo+":"+p.lot+":"+p.bin}>
      <td data-label={t.pickCols[0]} data-primary="">{lineOf(p.lineNo)?.title??"#"+p.lineNo}<span className={css.cellSub}>{lineOf(p.lineNo)?.sku}</span></td>
      <td data-label={t.pickCols[1]}>{p.lot}</td>
      <td data-label={t.pickCols[2]}>{p.bin}</td>
      <td data-label={t.pickCols[3]} data-time="">{p.expiryDate?day(p.expiryDate):t.noExpiry}</td>
      <td data-label={t.pickCols[4]} className={css.num}><input className={cx(css.input,css.qty)} type="number" min={0} max={p.quantity} step={1} inputMode="numeric"
       value={suggestion.qty[i]} aria-label={t.pickCols[4]+" "+(lineOf(p.lineNo)?.title??"")+" "+p.lot}
       onChange={e=>{const v=e.target.value;setSuggestion(s=>s.state==="ok"?{...s,qty:s.qty.map((q,n)=>n===i?v:q)}:s);}}/></td>
     </tr>)}</tbody></table></div>}
   <div className={cx(css.bar,css.barEnd)}>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("record")}>{t.close}</button>
    {suggestion.state==="ok"&&suggestion.picks.length>0&&<button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} onClick={()=>void pick()}><Boxes aria-hidden="true"/>{t.confirmPick}</button>}
   </div>
  </section></DrawnDialog>}

  {view==="issue"&&<DrawnDialog label={t.issueTitle(r.requestNo)} onClose={()=>setView("record")}><section className={css.form} aria-labelledby="so-issue">
   {inDialog}{justDone}
   <h2 id="so-issue">{t.issueTitle(r.requestNo)}</h2><p className={css.cardLead}>{t.issueLead}</p>
   <label className={css.field}>{t.carriedByField}<input className={css.input} maxLength={160} value={carriedBy} onChange={e=>setCarriedBy(e.target.value)} required/></label>
   <div className={cx(css.bar,css.barEnd)}>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("record")}>{t.close}</button>
    <button type="button" className={cx("button-primary",css.btn)} disabled={!!busy} onClick={()=>void issue()}><Truck aria-hidden="true"/>{t.issueBtn}</button>
   </div>
  </section></DrawnDialog>}

  {view==="undo"&&<DrawnDialog label={t.undoPick} onClose={()=>setView("record")}><section className={css.form} aria-labelledby="so-undo">
   {inDialog}
   <h2 id="so-undo">{t.undoPick}</h2><p className={css.cardLead}>{t.undoTitle}</p>
   <div className={cx(css.bar,css.barEnd)}>
    <button type="button" className={cx("button-secondary",css.btn)} onClick={()=>setView("record")}>{t.close}</button>
    <button type="button" className={cx("button-danger",css.btn)} disabled={!!busy} onClick={()=>void undo()}><Undo2 aria-hidden="true"/>{t.undoConfirm}</button>
   </div>
  </section></DrawnDialog>}

  <div className={css.split}>
   <section className={css.card} aria-labelledby="so-lines">
    <div className={css.cardHead}><h2 id="so-lines">{t.linesTitle}</h2><span className={css.pills}><OfficeStatusTag status={r.status} lang={lang}/>
     <OfficePriorityTag priority={r.priority} lang={lang}/>{backOrder>0&&<OfficeTag tone="waiting">{t.backOrderQty(backOrder)}</OfficeTag>}</span></div>
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{t.linesTitle}</caption>
     <thead><tr>{t.officeLineCols.map((c,i)=><th key={c} scope="col" className={i>0&&i!==4?css.num:undefined}>{c}</th>)}</tr></thead>
     <tbody>{r.lines.map(l=>{const picks=openPicks.filter(p=>p.lineNo===l.lineNo);return <tr key={l.lineNo}>
      <td data-label={t.officeLineCols[0]} data-primary="">{l.title}<span className={css.cellSub}>{l.sku}{l.unit?" · "+l.unit:""}</span>{l.approvalNote&&<span className={css.cellSub}>{l.approvalNote}</span>}</td>
      <td data-label={t.officeLineCols[1]} className={css.num}>{l.quantityRequested}</td>
      <td data-label={t.officeLineCols[2]} className={css.num}>{l.quantityApproved??"—"}</td>
      <td data-label={t.officeLineCols[3]} className={css.num}>{l.available??"—"}</td>
      <td data-label={t.officeLineCols[4]}>{picks.length?picks.map(p=><span key={p.pickId} className={css.pickCell}>{p.lot} × {p.quantity}
       <span className={css.cellSub}>{p.bin}{p.expiryDate?" · "+day(p.expiryDate):""}{p.issueRef?" · "+p.issueRef:""}</span></span>):"—"}</td>
      <td data-label={t.officeLineCols[5]} className={css.num}>{l.quantityIssued}</td>
      <td data-label={t.officeLineCols[6]} className={css.num}>{l.quantityReceived}</td>
     </tr>;})}</tbody></table></div>
   </section>
   <section className={css.card} aria-labelledby="so-record">
    <h2 id="so-record">{t.recordTitle}</h2>
    <dl className={css.kv}>{kv.map(([k,v])=><div key={k} className={css.kvRow}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h2>{t.timeline}</h2>
    {r.history.length?<ol className={css.timeline}>{r.history.map((h,i)=><li key={i}><b>{OFFICE_STATUS[lang][h.toStatus]}</b>
     <span className={css.cellSub}>{when(h.at)} · {h.actorName??t.unknownPerson}</span>{h.note&&<p>{h.note}</p>}</li>)}</ol>:<p className={css.hint}>{t.noHistory}</p>}
   </section>
  </div>
  <StockLinkedRecords key={r.version} kind="REQUEST" refValue={r.requestId} lang={lang}/>
  <section className={css.card} aria-labelledby="so-documents">
   <h2 id="so-documents">Documents</h2>
   <div className={css.bar}>
    <Link className={cx("button-secondary",css.btn)} href={printHref("request")}><Printer aria-hidden="true"/>{t.requisition}</Link>
    {openPicks.length>0&&<Link className={cx("button-secondary",css.btn)} href={printHref("pick")}><Printer aria-hidden="true"/>{t.pickList}</Link>}
    {r.issueRef&&<Link className={cx("button-secondary",css.btn)} href={printHref("issue")}><Printer aria-hidden="true"/>{t.issueNote}</Link>}
   </div>
  </section>
 </StockShell>;
}
