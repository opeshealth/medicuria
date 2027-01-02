"use client";
/**
 * Opening stock of medicines from Excel (owner, 28 December 2026: "Stock will be loaded via Excel. Build a template for them to download and
 * fill and upload."). The pharmacy's own page: medicines never go through the general stores.
 *
 * Head: "Download template" (the workbook the pharmacy service makes, with one line for each approved medicine of this hospital, so staff only
 * type batch, expiry, quantity, cost and location) and "Upload filled file". A chosen file is checked by the service and nothing is written
 * (POST opening-stock/check): the lines come back with what would happen and what is wrong, the lines with an error first, and the totals. A
 * medicine that is not on the approved list is an error line: it is added to the medicines list first, never created from the file. A file
 * without an error is sent in with one button; it then waits for one of the leaders the hospital picked (Control panel, m13.openingStock.approvers)
 * unless the pharmacy lets one person approve stock changes (m13.secondPerson.stock) and the file holds no controlled medicine. Below: the
 * files sent in, with their state, who and when, the decision for a leader, and the print of an applied file on the letterhead.
 *
 * No rule lives here: the service reads the file, matches the medicines, decides who may apply and writes the batches, the approved receipts,
 * the stock register and the audit record in one transaction. The same file is applied once; a button pressed twice sends the same command.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {BookOpen,Download,FileSpreadsheet,Upload} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {bff} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {useDates,useStockText} from "../stock-requests/shared";
import {Empty,Head,Pill,SearchBox,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";
import {StockShell} from "../stock-office/StockShell";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {PrintListLink} from "../print-lists/PrintListLink";
import {ACCEPT,HARD_LIMIT_BYTES,STATES,acceptable,fromBase64,matches,pick,toBase64} from "../stores/opening-stock/opening-stock-words";
import {ACTIONS,JOBS,MEDICINES_LIST_PAGE,WORDS,figure,fileError,jobsText,lineErrors} from "./medicine-opening-words";
import own from "./MedicineOpening.module.css";

type Row=Record<string,unknown>;
type Check={fileName:string;rowCount:number;errorLines:number;notFilled:number;medicines:number;newBatches:number;controlledLines:number;totalQuantity:string;totalValue:string|null;unvaluedLines:number;
 secondPersonRequired:boolean;approverJobs:string[];reasonConfigured:boolean;alreadySent:Row|null;rows:Row[];rowsShown:number};
type Listing={items:Row[];mayUpload:boolean;secondPersonRequired:boolean;approverJobs:string[];reasonConfigured:boolean};
type Picked={name:string;content:string;commandId:string};
type Deciding={id:string;ref:string;accept:boolean;own:boolean;rows:number;commandId:string};
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const n=(v:unknown)=>typeof v==="number"?v:Number(s(v))||0;
const PER_PAGE=25,LINES_PAGE=100;
const BASE="opening-stock";
/** A refusal of the service, or of the door in front of it, as the code this page has words for. */
class Refused extends Error{constructor(readonly code:string,readonly status:number){super(code);}}
async function ask<T>(method:"GET"|"POST",route:string,body?:unknown,key?:string):Promise<T>{
 const r=await bff<T>("pharmacy",method,route,method==="POST"?{body,idempotencyKey:key}:undefined);
 if(!r.ok)throw new Refused(r.error,r.status);
 return r.data;
}

export function MedicineOpeningPage(){
 const {lang}=useStockText();const w=WORDS[lang];const {day,when}=useDates();const staff=useStaffNames();
 const [list,setList]=useState<{state:"loading"}|{state:"failed"}|{state:"ok";value:Listing}>({state:"loading"});
 const [picked,setPicked]=useState<Picked|null>(null),[check,setCheck]=useState<Check|null>(null);
 const [busy,setBusy]=useState<string|null>(null),[note,setNote]=useState<{text:string;bad:boolean}|null>(null);
 const [q,setQ]=useState(""),[page,setPage]=useState(1);
 const [deciding,setDeciding]=useState<Deciding|null>(null),[reason,setReason]=useState("");
 const [open,setOpen]=useState<{id:string;ref:string;offset:number;rows:Row[]|null}|null>(null);
 const input=useRef<HTMLInputElement>(null);

 const problem=useCallback((e:unknown)=>fileError(e instanceof Refused?e.code:"pharmacy_unavailable",lang),[lang]);
 const load=useCallback(()=>{
  ask<Listing>("GET",BASE).then(v=>setList({state:"ok",value:{items:Array.isArray(v?.items)?v.items:[],mayUpload:v?.mayUpload===true,secondPersonRequired:v?.secondPersonRequired!==false,
   approverJobs:Array.isArray(v?.approverJobs)?v.approverJobs:[],reasonConfigured:v?.reasonConfigured!==false}}),()=>setList(o=>o.state==="ok"?o:{state:"failed"}));
 },[]);
 useEffect(()=>load(),[load]);
 const name=useCallback((id:string)=>{if(!id)return "—";return colleague(staff,id)?.displayName??w.someone;},[staff,w]);
 const amount=useCallback((v:unknown)=>v===null||v===undefined||s(v)===""?"—":figure(n(v),lang),[lang]);
 const hints=list.state==="ok"?list.value:null;

 /** The template, as the service made it from this hospital's approved medicines, saved by the browser. */
 const download=async()=>{
  setBusy("template");setNote(null);
  try{
   const t=await ask<{fileName?:string;mediaType?:string;contentBase64?:string}>("GET",BASE+"/template");
   const url=URL.createObjectURL(new Blob([fromBase64(s(t.contentBase64))],{type:s(t.mediaType)||"application/octet-stream"}));
   const a=document.createElement("a");a.href=url;a.download=s(t.fileName)||"medicines-opening-stock-template.xlsx";document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setNote({text:problem(e),bad:true});}
  finally{setBusy(null);}
 };
 /** A chosen file is read here and checked by the service. Nothing is written. */
 const choose=async(file:File|undefined)=>{
  if(input.current)input.current.value="";
  if(!file)return;
  setNote(null);setCheck(null);setPicked(null);setQ("");setPage(1);
  if(!acceptable(file.name)){setNote({text:fileError("opening_file_type_refused",lang),bad:true});return;}
  if(file.size>HARD_LIMIT_BYTES){setNote({text:fileError("opening_file_too_large",lang),bad:true});return;}
  setBusy("check");
  try{
   let content:string;
   try{content=toBase64(new Uint8Array(await file.arrayBuffer()));}catch{setNote({text:fileError("file_not_read",lang),bad:true});return;}
   // The check writes nothing, so each one is its own command.
   const result=await ask<Check>("POST",BASE+"/check",{fileName:file.name,contentBase64:content},uuidV4());
   setPicked({name:file.name,content,commandId:uuidV4()});setCheck({...result,rows:Array.isArray(result?.rows)?result.rows:[]});
  }catch(e){setNote({text:problem(e),bad:true});}
  finally{setBusy(null);}
 };
 /** Sends the checked file in. The command was made when the file was chosen: pressed twice, it is one sending. */
 const send=async()=>{
  if(!picked||!check)return;
  setBusy("send");setNote(null);
  try{
   const r=await ask<Row>("POST",BASE,{fileName:picked.name,contentBase64:picked.content},picked.commandId);
   setNote({text:r.alreadySent===true?w.already(s(r.state)):s(r.state)==="APPLIED"?w.applied(s(r.reference)):w.sent(jobsText(check.approverJobs,lang)),bad:false});
   setPicked(null);setCheck(null);load();
  }catch(e){setNote({text:problem(e),bad:true});}
  finally{setBusy(null);}
 };
 const cancel=()=>{setPicked(null);setCheck(null);setNote(null);setQ("");setPage(1);};
 /** The decision of a leader, or the sender taking the file back. */
 const decide=async()=>{
  if(!deciding)return;
  setBusy(deciding.id);setNote(null);
  try{
   const r=await ask<Row>("POST",BASE+"/"+deciding.id+"/decision",{decision:deciding.accept?"APPLY":"REFUSE",note:reason.trim()||null},deciding.commandId);
   setNote({text:s(r.state)==="APPLIED"?w.applied(s(r.reference)):w.refusedDone,bad:false});setDeciding(null);setReason("");load();
  }catch(e){setNote({text:problem(e),bad:true});if(e instanceof Refused&&(e.status===404||e.status===409)){setDeciding(null);load();}}
  finally{setBusy(null);}
 };
 /** The lines of a file sent in, a hundred at a time. */
 const lines=async(id:string,ref:string,offset:number)=>{
  setOpen({id,ref,offset,rows:null});
  try{const page=await ask<{rows?:Row[]}>("GET",BASE+"/"+id+"/lines/"+offset);setOpen({id,ref,offset,rows:Array.isArray(page?.rows)?page.rows:[]});}
  catch(e){setOpen(null);setNote({text:problem(e),bad:true});}
 };

 const shown=useMemo(()=>(check?.rows??[]).filter(r=>matches([s(r.line),s(r.code),s(r.name),s(r.location),s(r.batch),...lineErrors(r.errors,lang)],q)),[check,q,lang]);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(page,pages);
 const offList=(check?.rows??[]).some(r=>Array.isArray(r.errors)&&r.errors.includes("medicine_not_on_list"));
 const medicine=(r:Row)=><span>{s(r.name)||"—"}{r.controlled===true&&<> <Pill tone="waiting">{w.controlled}</Pill></>}</span>;
 const result=(r:Row)=>{const errors=lineErrors(r.errors,lang);
  return errors.length?<span className={own.errors}><Pill tone="urgent">{w.error}</Pill>{errors.map((e,i)=><span key={i}>{e}</span>)}</span>:<Pill tone={s(r.action)==="NEW_BATCH"?"info":"done"}>{pick(ACTIONS[s(r.action)]??["",""],lang)}</Pill>;};
 const pager=(current:number,total:number,go:(p:number)=>void)=>total>1&&<div className={own.pager}>
  <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={current<=1} onClick={()=>go(current-1)}>{w.previous}</button>
  <span aria-live="polite">{w.page(current,total)}</span>
  <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={current>=total} onClick={()=>go(current+1)}>{w.next}</button></div>;
 const blocked=!check||check.errorLines>0||check.alreadySent!==null||!check.reasonConfigured;

 return <StockShell>
  <Head variant="stock" icon={FileSpreadsheet} title={w.title} sub={w.sub} actions={<>
   <button type="button" className={cx("button-secondary",css.btn)} disabled={busy!==null} onClick={()=>void download()}><Download aria-hidden="true"/>{w.download}</button>
   {hints?.mayUpload!==false&&<button type="button" className={cx("button-primary",css.btn)} disabled={busy!==null||list.state!=="ok"} onClick={()=>input.current?.click()}><Upload aria-hidden="true"/>{w.upload}</button>}
   <input ref={input} type="file" accept={ACCEPT} className="visually-hidden" tabIndex={-1} aria-label={w.choose} onChange={e=>void choose(e.target.files?.[0])}/>
  </>}/>
  <p className={cx(css.line,own.narrow)} role="note">{w.desktop}</p>
  {hints&&!hints.mayUpload&&<p className={css.line} role="note">{w.noRight}</p>}
  {hints&&!hints.reasonConfigured&&<p className={css.crit} role="note">{w.noReason}</p>}
  {note&&<p className={note.bad?css.crit:css.line} role={note.bad?"alert":"status"}>{note.text}</p>}
  {busy==="check"&&<StateMessage kind="loading" lang={lang} message={w.checking}/>}

  {check&&picked&&<section className={cx(css.card,css.flush)} aria-label={w.checkTitle+" "+picked.name}>
   <div className={css.cardHead}><h2>{w.checkTitle} {picked.name}</h2></div>
   <p className={check.errorLines>0?css.crit:css.line} role="status">{check.errorLines>0?w.hasErrors(check.errorLines):w.clean}</p>
   <p className={css.line}>{w.summary({rows:check.rowCount,medicines:check.medicines,newBatches:check.newBatches,controlled:check.controlledLines,quantity:n(check.totalQuantity),value:check.totalValue?amount(check.totalValue):"",unvalued:check.unvaluedLines,notFilled:check.notFilled})}</p>
   {offList&&<p className={css.line}>{w.addFirst} <Link prefetch={false} className={own.inline} href={MEDICINES_LIST_PAGE}><BookOpen aria-hidden="true" size={16}/>{w.openList}</Link></p>}
   {check.alreadySent&&<p className={css.crit} role="alert">{w.already(s(check.alreadySent.state))}</p>}
   {!check.reasonConfigured&&<p className={css.crit} role="alert">{w.noReason}</p>}
   {check.errorLines===0&&!check.alreadySent&&<p className={css.line}>{check.controlledLines>0?w.controlledSecond+" "+w.whoApplies(jobsText(check.approverJobs,lang)):check.secondPersonRequired?w.whoApplies(jobsText(check.approverJobs,lang)):w.oneMay}</p>}
   <div className={css.actions}>
    <button type="button" className={cx("button-primary",css.btn)} disabled={busy!==null||blocked} onClick={()=>void send()}>{check.secondPersonRequired?w.send:w.apply}</button>
    <button type="button" className={cx("button-secondary",css.btn)} disabled={busy!==null} onClick={cancel}>{w.cancel}</button>
   </div>
   <div className={css.bar}><SearchBox value={q} onChange={v=>{setQ(v);setPage(1);}} label={w.search}/><span className={css.count} aria-live="polite">{w.of(shown.length,check.rows.length)}</span></div>
   {check.rowsShown<check.rowCount&&<p className={css.line}>{w.firstShown(check.rowsShown,check.rowCount)}</p>}
   {shown.length===0?<Empty icon={false}>{w.noMatch}</Empty>:
    <Table caption={w.checkTitle+" "+picked.name} cols={w.cols} numeric={[0,7,9]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>({key:s(r.line),urgent:lineErrors(r.errors,lang).length>0,cells:[
     s(r.line),result(r),s(r.code)||"—",medicine(r),s(r.unit)||"—",s(r.batch)||"—",r.expiryDate?day(s(r.expiryDate)):"—",amount(r.quantity),s(r.location)||"—",amount(r.value)]}))}/>}
   {pager(at,pages,setPage)}
  </section>}

  {deciding&&<section className={css.card} role="group" aria-label={deciding.ref}>
   <p className={css.line}>{deciding.accept?w.confirmApply(deciding.ref,deciding.rows):deciding.own?w.confirmWithdraw(deciding.ref):w.confirmRefuse(deciding.ref)}</p>
   {!deciding.accept&&<label className={css.field}>{deciding.own?w.reasonOwn:w.reason}<input type="text" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
   <div className={css.actions}>
    <button type="button" className={cx("button-primary",css.btn)} disabled={busy!==null||(!deciding.accept&&!deciding.own&&reason.trim().length<5)} onClick={()=>void decide()}>{deciding.accept?w.yesApply:deciding.own?w.yesWithdraw:w.yesRefuse}</button>
    <button type="button" className={cx("button-secondary",css.btn)} disabled={busy!==null} onClick={()=>{setDeciding(null);setReason("");}}>{w.cancel}</button>
   </div>
  </section>}

  <section className={cx(css.card,css.flush)} aria-label={w.pastTitle}>
   <div className={css.cardHead}><h2>{w.pastTitle}</h2></div>
   {list.state==="failed"?<StateMessage kind="unavailable" lang={lang} message={w.unread} onRetry={load}/>:
    list.state==="loading"?<StateMessage kind="loading" lang={lang} message={w.reading}/>:
    list.value.items.length===0?<Empty icon={false}>{w.none}</Empty>:
    <Table caption={w.pastTitle} cols={w.pastCols} numeric={[5,6,7]} rows={list.value.items.map(r=>{
     const id=s(r.importId),ref=s(r.reference),state=s(r.state),mine=r.own===true;
     const start=(accept:boolean,ownFile:boolean)=>{setReason("");setDeciding({id,ref,accept,own:ownFile,rows:n(r.rowCount),commandId:uuidV4()});};
     return {key:id,cells:[
      <b key="r">{ref}</b>,
      <span key="f">{s(r.fileName)}{n(r.controlledLines)>0&&<small className={own.sub}>{w.controlled}: {figure(n(r.controlledLines),lang)}</small>}</span>,
      <Pill key="s" tone={state==="APPLIED"?"done":state==="REFUSED"?"idle":"waiting"}>{pick(STATES[state]??["",""],lang)}</Pill>,
      <span key="u">{name(s(r.uploadedBy))}<small className={own.sub}>{when(s(r.uploadedAt))}</small></span>,
      r.decidedBy?<span key="d">{name(s(r.decidedBy))}<small className={own.sub}>{[JOBS[s(r.decidedAs)]&&s(r.decidedAs)!=="UPLOADER"?w.as(pick(JOBS[s(r.decidedAs)],lang)):"",when(s(r.decidedAt)),s(r.decisionNote)].filter(Boolean).join(" · ")}</small></span>:"—",
      figure(n(r.rowCount),lang),figure(n(r.totalQuantity),lang),amount(r.totalValue),
      <span key="a" className={css.actions}>
       {r.mayApply===true&&<button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==null} onClick={()=>start(true,mine)}>{w.applyRow}</button>}
       {r.mayRefuse===true&&<button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy!==null} onClick={()=>start(false,mine)}>{mine?w.withdrawRow:w.refuseRow}</button>}
       <button type="button" className={cx("button-secondary",css.rowBtn)} aria-expanded={open?.id===id} onClick={()=>open?.id===id?setOpen(null):void lines(id,ref,0)}>{open?.id===id?w.hideLines:w.lines}</button>
       {state==="APPLIED"&&<PrintListLink list="pharmacy-opening-stock-import" className={cx("button-secondary",css.rowBtn)} label={[w.print,w.print]} query={{importId:id}}/>}
      </span>]};})}/>}
  </section>

  {open&&<section className={cx(css.card,css.flush)} aria-label={w.linesOf+" "+open.ref}>
   <div className={css.cardHead}><h2>{w.linesOf} {open.ref}</h2></div>
   {open.rows===null?<StateMessage kind="loading" lang={lang} message={w.reading}/>:
    <Table caption={w.linesOf+" "+open.ref} cols={w.lineCols} numeric={[0,7,9,10]} rows={open.rows.map(r=>({key:s(r.line),cells:[
     s(r.line),<Pill key="p" tone={r.newBatch===true?"info":"done"}>{pick(ACTIONS[r.newBatch===true?"NEW_BATCH":"ADD_TO_BATCH"],lang)}</Pill>,s(r.code),medicine(r),s(r.unit),s(r.batch),
     r.expiryDate?day(s(r.expiryDate)):"—",amount(r.quantity),s(r.location),amount(r.unitCost),amount(r.value)]}))}/>}
   {open.rows!==null&&(open.offset>0||open.rows.length===LINES_PAGE)&&<div className={own.pager}>
    <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={open.offset===0} onClick={()=>void lines(open.id,open.ref,Math.max(0,open.offset-LINES_PAGE))}>{w.previous}</button>
    <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={open.rows.length<LINES_PAGE} onClick={()=>void lines(open.id,open.ref,open.offset+LINES_PAGE)}>{w.next}</button></div>}
  </section>}
 </StockShell>;
}
