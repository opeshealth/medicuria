"use client";
/**
 * Counter sale of the pharmacy (owner, 2 January 2027): a medicine sold without a prescription to somebody who walks in.
 *
 * Shortest path: New counter sale, search the medicine, its quantity, Save. The bill goes to the cashier; the row reads "Waiting for payment", turns to
 * "Paid, hand over" by itself, and its button hands the medicine over. The list reads itself again while the page is open.
 *
 * No rule lives here. The pharmacy service decides who sells, what may be sold, the stock, whether the payment comes first and when an unpaid sale ends;
 * billing makes the bill and its amounts. A save whose answer was lost is sent again with its first command id, so it never makes a second sale.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Check,HandCoins,Plus,Printer,RefreshCw,Send,ShoppingBasket,Trash2,Undo2,X} from "lucide-react";
import {Field,FormError,InFrontDialog,StateMessage} from "../dashboards/kit";
import {Chips,Empty,Head,Pill,SearchBox,Table,cx,drawnCss as css,type PillTone} from "../drawn-work/DrawnWork";
import {StockShell} from "../stock-office/StockShell";
import {StockPager,stockMoney} from "../stock-office/StockOfficeShared";
import {useDates,useStockText} from "../stock-requests/shared";
import {LiveBox} from "../shared-pickers/LiveBox";
import {DateInput} from "../ui/DateInput";
import {PhoneInput} from "../ui/PhoneInput";
import {printDocument} from "../print/PrintPreview";
import {StockListPreview} from "../stock-office/StockHeadActions";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {call} from "../../lib/billing-and-cashier/client";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {sendSave} from "../../lib/answer-lost";
import {bff} from "../../lib/clinical-bff";
import {facilityToday} from "../../lib/facility-profile";
import {liveSearch} from "../../lib/registry/live-search";
import {uuidV4} from "../../lib/uuid";
import {SALE_STATES,STATE_WORDS,billingSilent,lineProblem,medicinesOf,refusalDetails,returnLines,saleBody,saleOf,salesAddress,salesPageOf,salesSearch,stateWords,stillOut,type CounterMedicine,type Draft,type Lang,type Sale,type SalesPage} from "../../lib/pharmacy/counter-sale";
import {WORDS,saleError} from "./counter-sale-words";
import own from "./CounterSales.module.css";

const BASE="/api/pharmacy/proxy/";
const TONE:Record<string,PillTone>={WAITING_PAYMENT:"waiting",PAID_READY:"info",HANDED_OVER:"done",CANCELLED:"idle",EXPIRED:"idle"};
type Listing={state:"loading"}|{state:"failed"|"refused";code:string}|{state:"ok";value:SalesPage};
type Note={text:string;bad:boolean}|null;

/** One save of a counter sale; the refusal comes back as the sentence to show. */
async function save(route:string,body:unknown,lang:Lang,nameOf:(code:string)=>string):Promise<{ok:true;sale:Sale}|{ok:false;code:string;text:string;/** The medicine the refusal names. */about:string}>{
 const r=await sendSave("pharmacy",BASE+route,{body,key:uuidV4()});
 if(r.ok){announceQueueChanged();return {ok:true,sale:saleOf(r.data)};}
 // Every refusal names the medicine first, but the one about the time: it gives the days.
 const said=refusalDetails(r.said),[about="",number=""]=r.code==="counter_sale_return_too_late"?["",...said]:said;
 return {ok:false,code:r.code,about:about?nameOf(about):"",text:saleError(r.code,lang,about?nameOf(about):"",number)};
}

export function CounterSalesPage(){
 const {lang}=useStockText();const w=WORDS[lang];const {when}=useDates();
 const [list,setList]=useState<Listing>({state:"loading"}),[note,setNote]=useState<Note>(null),[busy,setBusy]=useState("");
 const [state,setState]=useState(""),[day,setDay]=useState(""),[page,setPage]=useState(1),[q,setQ]=useState("");
 const [adding,setAdding]=useState(false),[cancelling,setCancelling]=useState<Sale|null>(null),[returning,setReturning]=useState<Sale|null>(null);
 // The bills whose cancellation waits for another person: read from billing where this person may read it, and added when it is asked for here.
 const mayReadBilling=useMayRead("billing"),[asked,setAsked]=useState<ReadonlySet<string>>(new Set()),[askedHere,setAskedHere]=useState<ReadonlySet<string>>(new Set());
 const readAsked=useCallback(async()=>{
  if(!mayReadBilling)return;
  const r=await call<{invoiceId?:unknown}[]>("GET","worklists/cancellation-requests",{query:{status:"REQUESTED"}});
  // Read whole: one that was refused since leaves the list, also when it was asked for here.
  if(r.ok&&Array.isArray(r.data)){setAsked(new Set(r.data.map(x=>String(x.invoiceId??""))));setAskedHere(new Set());}
 },[mayReadBilling]);
 // The words go to the service, which looks in every sale, a moment after the last letter.
 const [sought,setSought]=useState(""),searching=sought!=="";
 useEffect(()=>{const t=setTimeout(()=>setSought(q.trim()),300);return ()=>clearTimeout(t);},[q]);
 const latest=useRef(0);
 const load=useCallback(async()=>{
  const mine=++latest.current;
  // A name or a phone never stands in an address: a search is sent as a body.
  const first=sought?await bff<unknown>("pharmacy","POST","counter-sales/search",{body:salesSearch({q:sought,state,day,page})}):await bff<unknown>("pharmacy","GET",salesAddress({state,day,page}));
  if(mine!==latest.current)return;
  // A failed refresh leaves the sales that are on the screen.
  if(!first.ok){setList(o=>first.status===403?{state:"refused",code:first.error}:o.state==="ok"?o:{state:"failed",code:first.error});return;}
  setList({state:"ok",value:salesPageOf(first.data)});
 },[state,day,page,sought]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{void readAsked();},[readAsked]);
 useAutoRefresh(()=>Promise.all([load(),readAsked()]),busy===""&&!adding&&!cancelling&&!returning,15000);

 const sales=useMemo(()=>list.state==="ok"?list.value.sales:[],[list]);
 const value=list.state==="ok"?list.value:null;
 const cancelWaits=(x:Sale)=>x.cancellationAsked||x.state==="WAITING_PAYMENT"&&x.invoiceId!==""&&(asked.has(x.invoiceId)||askedHere.has(x.invoiceId));
 const nameIn=(x:Sale)=>(code:string)=>x.lines.find(l=>l.code===code)?.name??code;
 const money=(x:Sale)=>x.totalMinor===null?"—":stockMoney(x.totalMinor,x.currency,lang);
 const items=(x:Sale)=><div className={own.items}>{x.lines.map((l,i)=><span key={i}>{l.quantity} × {l.name}{l.unit&&<small className={own.sub}>{l.unit}</small>}{Number(l.returned)>0&&<small className={own.sub}>{w.cameBack(l.returned)}</small>}</span>)}</div>;
 const under=(x:Sale)=>x.refusal?saleError(x.refusal,lang,x.refusalProducts.map(nameIn(x)).join(", ")):x.state==="WAITING_PAYMENT"?(!x.invoice&&!x.billingReached?w.billWaiting:[x.billingState==="PART_PAID"?w.partPaid:"",x.expiresAt?w.until(when(x.expiresAt)):""].filter(Boolean).join(" · ")):x.state==="HANDED_OVER"?when(x.handedAt):x.reason;

 const handOver=async(x:Sale)=>{
  setBusy(x.id);setNote(null);
  const r=await save("counter-sales/"+x.id+"/hand-over",{},lang,nameIn(x));
  // Paid, and the medicine is gone: the customer gets the money back at the cashier.
  setNote(r.ok?{text:w.handed,bad:false}:{text:r.code==="counter_sale_stock_missing"&&x.state==="PAID_READY"?w.stockGone(r.about||x.lines.map(l=>l.name).join(", ")):r.text,bad:true});
  await load();setBusy("");
 };
 const slip=(x:Sale)=>printDocument({kind:"receipt",paper:"80mm",title:w.slipTitle,number:x.reference,date:when(x.at),
  subject:[[w.customerShort,{text:x.customer||w.walkIn,strong:true}],...(x.phone?[[w.phoneShort,x.phone] as [string,string]]:[])],
  record:{kind:"COUNTER_SALE",ref:x.id},markCopies:true,
  sections:[{type:"table",columns:[{label:w.slipCols[0]},{label:w.slipCols[1],align:"right"}],rows:x.lines.map(l=>[l.name,[l.quantity,l.unit].filter(Boolean).join(" ")])},
   {type:"facts",rows:[[w.bill,x.invoice||null],[w.amount,x.totalMinor===null?null:{text:money(x),strong:true}],[w.state,stateWords(x.state,lang)]]},
   ...(x.state==="WAITING_PAYMENT"?[{type:"notes" as const,items:[w.slipNote]}]:[])]},lang);

 const chosen=(fn:()=>void)=>{fn();setPage(1);setNote(null);};
 return <StockShell>
  <Head variant="stock" icon={ShoppingBasket} title={w.title} sub={w.sub} actions={<>
   <button type="button" className={cx("button-secondary",css.btn)} disabled={busy!==""} onClick={()=>{setNote(null);void load();void readAsked();}}><RefreshCw aria-hidden="true"/>{w.refresh}</button>
   {value?.maySell&&<button type="button" className={cx("button-primary",css.btn)} disabled={busy!==""} onClick={()=>{setNote(null);setAdding(true);}}><Plus aria-hidden="true"/>{w.add}</button>}
   {value&&<StockListPreview label={lang==="fr"?"Imprimer la liste":"Print list"} title={w.title} lang={lang} cols={w.cols.filter(c=>c!=="")}
    note={value.total>sales.length?(lang==="fr"?`Cette feuille porte les ${sales.length} ventes de la page ${page} sur ${value.total}.`:`This sheet holds the ${sales.length} sales of page ${page}, out of ${value.total}.`):undefined}
    rows={sales.map(x=>({key:x.id,cells:[<span key="c"><b>{x.customer||w.walkIn}</b><small>{[x.phone,x.reference,when(x.at)].filter(Boolean).join(" · ")}</small></span>,
     x.lines.map(l=>[l.quantity+" × "+l.name,l.unit,Number(l.returned)>0?w.cameBack(l.returned):""].filter(Boolean).join(" ")).join("; "),money(x),x.invoice||"—",
     <span key="s">{stateWords(x.state,lang)}{cancelWaits(x)&&<small>{w.cancelAsked}</small>}</span>]}))}/>}
  </>}/>
  <p className={cx(css.line,own.narrow)} role="note">{w.desktop}</p>
  {value&&!value.on&&<p className={css.line} role="note">{w.off}</p>}
  {value?.on&&!value.maySell&&<p className={css.line} role="note">{w.refused}</p>}
  {note&&<p className={note.bad?css.crit:css.line} role={note.bad?"alert":"status"}>{note.text}</p>}

  {value&&billingSilent(sales)&&<p className={css.crit} role="alert">{w.billingSilent} <button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy!==""} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{w.retry}</button></p>}

  {list.state!=="refused"&&<div className={css.bar}>
   <SearchBox value={q} onChange={v=>{setQ(v);setPage(1);}} label={w.search}/>
   <DateInput type="date" aria-label={w.day} value={day} max={facilityToday()} onChange={e=>{const v=e.target.value;chosen(()=>setDay(v));}}/>
   {day!==facilityToday()&&<button type="button" className={cx("button-secondary",css.btn)} onClick={()=>chosen(()=>setDay(facilityToday()))}>{w.today}</button>}
   {day&&<button type="button" className={cx("button-secondary",css.btn)} onClick={()=>chosen(()=>setDay(""))}>{w.allDays}</button>}
  </div>}
  {value&&<Chips label={w.states} active={state} onChange={k=>chosen(()=>setState(k))} items={[{key:"",label:w.all,count:Object.values(value.byState).reduce((a,b)=>a+b,0)},
   ...SALE_STATES.map(k=>({key:k,label:STATE_WORDS[k][lang==="fr"?1:0],count:value.byState[k]??0}))]}/>}

  <section className={cx(css.card,css.flush)} aria-label={w.title}>
   {list.state==="loading"?<StateMessage kind="loading" lang={lang} message={w.reading}/>:
    list.state==="refused"?<StateMessage kind="denied" lang={lang} message={saleError(list.code,lang)}/>:
    list.state==="failed"?<StateMessage kind="unavailable" lang={lang} message={w.unread} onRetry={()=>void load()}/>:
    sales.length===0?<Empty icon={false}>{searching||state?w.noMatch:day?w.noneDay:w.none}</Empty>:
    <Table caption={w.title} cols={w.cols} numeric={[2]} rows={sales.map(x=>({key:x.id,cells:[
     <span key="c"><b>{x.customer||w.walkIn}</b><small className={own.sub}>{[x.phone,x.reference,when(x.at)].filter(Boolean).join(" · ")}</small></span>,
     items(x),money(x),x.invoice||"—",
     <span key="s"><Pill tone={TONE[x.state]??"idle"}>{stateWords(x.state,lang)}</Pill>{cancelWaits(x)&&<> <Pill tone="waiting">{w.cancelAsked}</Pill></>}{under(x)&&<small className={own.sub}>{under(x)}</small>}</span>,
     <span key="a" className={css.actions}>
      {x.mayHandOver&&<button type="button" className={cx("button-primary",css.rowBtn)} disabled={busy!==""} onClick={()=>void handOver(x)}><HandCoins aria-hidden="true"/>{w.handOver}</button>}
      <button type="button" className={cx("button-secondary",css.rowBtn)} onClick={()=>slip(x)}><Printer aria-hidden="true"/>{w.slip}</button>
      {x.mayCancel&&!cancelWaits(x)&&<button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy!==""} onClick={()=>{setNote(null);setCancelling(x);}}><X aria-hidden="true"/>{w.cancel}</button>}
      {x.mayReturn&&<button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy!==""} onClick={()=>{setNote(null);setReturning(x);}}><Undo2 aria-hidden="true"/>{w.return}</button>}
     </span>]}))}/>}
   {value&&<StockPager page={page} pages={Math.ceil(value.total/value.pageSize)} onPage={setPage} lang={lang}/>}
  </section>

  {adding&&value&&<NewSale lang={lang} nameRequired={value.nameRequired} onClose={()=>{setAdding(false);void load();}} onSaved={x=>{setAdding(false);chosen(()=>{setState("");setDay("");setQ("");});setNote({text:x.billingReached?w.saved:w.savedNoBill,bad:!x.billingReached});void load();}}/>}
  {cancelling&&<CancelSale lang={lang} sale={cancelling} nameOf={nameIn(cancelling)} onClose={()=>{setCancelling(null);void load();}} onDone={()=>{setCancelling(null);setNote({text:w.cancelled,bad:false});void load();}} onAsked={()=>{const id=cancelling.invoiceId;setAskedHere(s=>new Set(s).add(id));setCancelling(null);setNote({text:w.cancelAskedNote,bad:false});void load();}}/>}
  {returning&&<ReturnSale lang={lang} sale={returning} nameOf={nameIn(returning)} onClose={()=>{setReturning(null);void load();}} onDone={()=>{setReturning(null);setNote({text:w.returned,bad:false});void load();}}/>}
 </StockShell>;
}

/** The form: the medicine first, then its quantity; the customer's name and phone are optional unless the hospital asks for the name. */
function NewSale({lang,nameRequired,onClose,onSaved}:{lang:Lang;nameRequired:boolean;onClose:()=>void;onSaved:(x:Sale)=>void}){
 const w=WORDS[lang];
 const [words,setWords]=useState(""),[found,setFound]=useState<CounterMedicine[]|null>(null),[looking,setLooking]=useState(false),[failed,setFailed]=useState("");
 const [lines,setLines]=useState<Draft[]>([]),[name,setName]=useState(""),[phone,setPhone]=useState(""),[tried,setTried]=useState(false),[busy,setBusy]=useState(false),[err,setErr]=useState("");
 const finder=useMemo(()=>liveSearch(async(words:string)=>bff<unknown>("pharmacy","GET","counter-sales/medicines?"+new URLSearchParams({q:words}).toString()),{
  searching:setLooking,answer:r=>{if(r.ok){setFound(medicinesOf(r.data,lang));setFailed("");}else{setFound(null);setFailed(r.error);}},failed:()=>{setFound(null);setFailed("network");}}),[lang]);
 useEffect(()=>()=>finder.cancel(),[finder]);
 const type=(v:string)=>{setWords(v);setErr("");const q=v.trim();if(q)finder.type(q.slice(0,80));else{finder.cancel();setFound(null);setFailed("");}};
 const add=(key:string)=>{
  const m=found?.find(x=>x.key===key);if(!m)return;
  finder.cancel();setWords("");setFound(null);setErr("");
  // One line for each medicine: chosen again with another unit, the unit of its line changes.
  setLines(l=>l.some(x=>x.medicine.code===m.code)?l.map(x=>x.medicine.code===m.code?{...x,medicine:m}:x):[...l,{medicine:m,quantity:"1"}]);
 };
 const problem=(l:Draft)=>{const p=lineProblem(l),n=l.medicine.name;return p==="quantity"?w.quantityWrong(n):p==="most"?w.overMost(n,String(l.medicine.most)):p==="stock"?w.tooMany(n,String(l.medicine.available)):"";};
 const nameWrong=nameRequired&&name.trim().length<2;
 const send=async()=>{
  setTried(true);setErr("");
  if(!lines.length){setErr(w.chooseFirst);return;}
  if(nameWrong||lines.some(problem))return;
  setBusy(true);
  const r=await save("counter-sales",saleBody(name,phone,lines),lang,code=>lines.find(l=>l.medicine.code===code)?.medicine.name??code);
  setBusy(false);
  if(r.ok)onSaved(r.sale);else setErr(r.text);
 };
 return <InFrontDialog open onClose={onClose} title={w.add} icon={ShoppingBasket} lang={lang} busy={busy} dirty={lines.length>0||name.trim()!==""||phone.trim()!==""}
  footer={<><button type="submit" form="counter-sale-form" className="button-primary" disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{w.save}</button>
   <button type="button" className="button-secondary" disabled={busy} onClick={onClose}><X aria-hidden="true"/>{w.keep}</button></>}>
  <form id="counter-sale-form" className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!busy)void send();}}>
   <FormError message={err}/>
   <div><label htmlFor="counter-sale-medicine">{w.medicine}</label>
    <LiveBox id="counter-sale-medicine" value={words} busy={looking} disabled={busy} listLabel={w.medicines} placeholder={w.find} describedBy="counter-sale-found" maxLength={80}
     options={(found??[]).map(m=>({v:m.key,l:m.name,sub:[m.available+(m.unit?" "+m.unit:""),m.code].filter(Boolean).join(" · ")}))} onType={type} onAsk={()=>{const q=words.trim();if(q)finder.type(q.slice(0,80));}} onPick={add}/>
    <small id="counter-sale-found" role="status">{looking?w.looking:failed?(failed==="network"?w.findFailed:saleError(failed,lang)):found&&!found.length?w.notFound:""}</small></div>
   {lines.length>0&&<table className="list-rows"><caption className="visually-hidden">{w.medicines}</caption>
    <thead><tr>{w.formCols.map((c,i)=><th key={i} scope="col">{c||<span className="visually-hidden">{w.remove}</span>}</th>)}</tr></thead>
    <tbody>{lines.map(l=>{const bad=problem(l),code=l.medicine.code,id="counter-sale-q-"+code;return <tr key={code}>
     <td>{l.medicine.name}</td><td>{l.medicine.available} {l.medicine.unit}</td>
     <td><input id={id} className={own.quantity} type="text" inputMode="numeric" maxLength={6} value={l.quantity} disabled={busy} aria-label={w.quantity+" · "+l.medicine.name} aria-invalid={bad&&(tried||l.quantity)?true:undefined} aria-describedby={bad?id+"-why":undefined}
       onChange={e=>{const v=e.target.value;setErr("");setLines(all=>all.map(x=>x.medicine.code===code?{...x,quantity:v}:x));}}/>
      {bad&&(tried||l.quantity)&&<small id={id+"-why"} className="field-error">{bad}</small>}</td>
     <td><button type="button" className={cx("button-secondary",css.rowBtn)} disabled={busy} onClick={()=>setLines(all=>all.filter(x=>x.medicine.code!==code))}><Trash2 aria-hidden="true"/>{w.remove}</button></td></tr>;})}</tbody></table>}
   <Field label={w.name} lang={lang} required={nameRequired} optional={!nameRequired} error={tried&&nameWrong?w.nameFirst:null}><input type="text" autoComplete="off" maxLength={120} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></Field>
   <Field label={w.phone} lang={lang} optional><PhoneInput lang={lang} autoComplete="off" maxLength={40} value={phone} disabled={busy} onValueChange={setPhone}/></Field>
  </form>
 </InFrontDialog>;
}

/** What a customer brings back after the hand-over. The service puts it in quarantine and asks the cashier to give the money back. */
function ReturnSale({lang,sale,nameOf,onClose,onDone}:{lang:Lang;sale:Sale;nameOf:(code:string)=>string;onClose:()=>void;onDone:()=>void}){
 const w=WORDS[lang];const [typed,setTyped]=useState<Record<number,string>>({}),[reason,setReason]=useState(""),[tried,setTried]=useState(false),[busy,setBusy]=useState(false),[err,setErr]=useState("");
 const short=reason.trim().length<5,lines=returnLines(sale,typed);
 const send=async()=>{
  setTried(true);setErr("");if(short||!lines)return;
  setBusy(true);const r=await save("counter-sales/"+sale.id+"/return",{lines,reason:reason.trim()},lang,nameOf);setBusy(false);
  if(r.ok)onDone();else setErr(r.text);
 };
 return <InFrontDialog open onClose={onClose} title={w.returnTitle} description={w.returnNote} icon={Undo2} lang={lang} busy={busy} dirty={reason.trim()!==""||Object.values(typed).some(Boolean)}
  footer={<><button type="submit" form="counter-sale-return" className="button-primary" disabled={busy} aria-busy={busy||undefined}><Undo2 aria-hidden="true"/>{w.doReturn}</button>
   <button type="button" className="button-secondary" disabled={busy} onClick={onClose}><X aria-hidden="true"/>{w.keep}</button></>}>
  <form id="counter-sale-return" className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!busy)void send();}}>
   <FormError message={err||(tried&&!lines?w.returnWrong:"")}/>
   <p><b>{sale.customer||w.walkIn}</b> · {sale.reference}</p>
   <table className="list-rows"><caption className="visually-hidden">{w.medicines}</caption>
    <thead><tr>{w.returnCols.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
    <tbody>{sale.lines.map((l,i)=>{const no=l.no;return <tr key={i}><td>{l.name}</td><td>{l.quantity} {l.unit}</td><td>{l.returned}</td>
     <td>{no!==null&&stillOut(l)>0&&<input className={own.quantity} type="text" inputMode="numeric" maxLength={6} value={typed[no]??""} disabled={busy} aria-label={w.returnCols[3]+" · "+l.name} onChange={e=>{const v=e.target.value;setErr("");setTyped(t=>({...t,[no]:v}));}}/>}</td></tr>;})}</tbody></table>
   <Field label={w.reason} lang={lang} required error={tried&&short?w.reasonShort:null}><input type="text" maxLength={240} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></Field>
  </form>
 </InFrontDialog>;
}

/** Cancels an unpaid sale with its bill. Where the hospital wants two people for it, the same reason is sent to billing as a request another person decides. */
function CancelSale({lang,sale,nameOf,onClose,onDone,onAsked}:{lang:Lang;sale:Sale;nameOf:(code:string)=>string;onClose:()=>void;onDone:()=>void;onAsked:()=>void}){
 const w=WORDS[lang];const [reason,setReason]=useState(""),[tried,setTried]=useState(false),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[two,setTwo]=useState(false);
 const short=reason.trim().length<5;
 const send=async()=>{
  setTried(true);setErr("");if(short)return;
  setBusy(true);const r=await save("counter-sales/"+sale.id+"/cancel",{reason:reason.trim()},lang,nameOf);setBusy(false);
  if(r.ok){onDone();return;}
  if(r.code==="counter_sale_cancel_needs_second_person"&&sale.invoiceId)setTwo(true);
  setErr(r.text);
 };
 const ask=async()=>{
  setTried(true);setErr("");if(short)return;
  setBusy(true);const r=await sendSave("billing","/api/billing-and-cashier/proxy/invoices/"+sale.invoiceId+"/cancellation-requests",{body:{reason:reason.trim()},key:uuidV4()});setBusy(false);
  // Asked for before, here or at the cashier: it waits all the same.
  if(r.ok||r.code==="cancellation_already_requested"){announceQueueChanged();onAsked();}else setErr(saleError(r.code,lang));
 };
 return <InFrontDialog open onClose={onClose} title={w.cancelTitle} description={w.cancelNote} icon={X} size="simple" lang={lang} busy={busy}
  footer={<><button type="submit" form="counter-sale-cancel" className={two?"button-primary":"button-danger"} disabled={busy} aria-busy={busy||undefined}>{two?<Send aria-hidden="true"/>:<X aria-hidden="true"/>}{two?w.askCancel:w.doCancel}</button>
   <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>{w.keep}</button></>}>
  <form id="counter-sale-cancel" className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!busy)void (two?ask():send());}}>
   <FormError message={err}/>
   <p><b>{sale.customer||w.walkIn}</b> · {sale.reference}</p>
   <Field label={w.reason} lang={lang} required error={tried&&short?w.reasonShort:null}><input type="text" maxLength={240} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></Field>
  </form>
 </InFrontDialog>;
}
