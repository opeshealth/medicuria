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
import {formatMinor} from "../../../lib/billing-and-cashier/format";
import {DateInput} from "../../ui/DateInput";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import Link from "next/link";
import {ClipboardCheck,Download,FileDown,PackagePlus,Printer,Send,Trash2} from "lucide-react";
import {useLab,useTestNames,rows,s,when,type Row,whenDay} from "../lab-kit";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {staffName as registeredName} from "../../notes/use-staff-names";
import {useStaffNames} from "../lab-kit";
import {plainCode} from "../lab-text";
import {facilityToday,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {OperationsError,call} from "../../../lib/facility-configuration/api";
import {call as hrCall} from "../../../lib/hr/client";
import {commandIds} from "../../../lib/nursing/task-direction";
import {askingUnits,createRequest,failure,getCatalogue,getRequestUnits,type RequestUnit} from "../../../lib/stock-requests/api";
import {refusalText} from "../../../lib/stock-requests/labels";
import {call as billingCall} from "../../../lib/billing-and-cashier/client";
import {uuidV4} from "../../../lib/uuid";
import {useMayRead,useModuleOn} from "../../../lib/app-shell/viewer-access";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../../print/Letterhead";
import type {LabPageText} from "../lab-pages-text";
import {DrawnRow,DrawnTable,EmptyLine,ReadLine,StaleLine,minutes,num,useLabStock,type StockLot} from "../lab-drawn-bits";
import {ReportChart,ReportFigures} from "../../reports/ReportParts";
import {countRows,periodBefore,rangeWords,type Breakdown} from "../../reports/report-model";
import {NO_RANGE,changeDay,periodDays} from "../lab-report-days";
import {pages as css,f} from "../lab-classes";
import {SidePanel} from "./SidePanel";
import {LabPaperPreview} from "../LabPaperPreview";
import "../lab-print.css";
import {printWithRelease} from "../../print/print-release";

/** The real stock-request system (M22 department requests), where a laboratory request is made and followed. */
const STOCK_REQUESTS="/workforce/stock-requests",STOCK_NEW=STOCK_REQUESTS+"/new";

const statusOf=(lot:StockLot,t:LabPageText):[string,string]=>{
 if(lot.statusWord==="EXPIRED")return [css.bad,t.rgStatusExpired];
 if(lot.statusWord==="EXPIRING")return [css.warn,t.rgStatusExpiring];
 if(lot.low)return [css.warn,t.rgStatusLow];
 return [css.ok,t.rgStatusOk];
};
/** Drawn "Exp 03/2027"; a lot that is expired or about to expire shows its full day, as drawn. */
const expiryText=(lot:StockLot)=>{
 const day=/^(\d{4})-(\d{2})-(\d{2})/.exec(lot.expiryDate);if(!day)return lot.expiryDate||"—";
 return (lot.statusWord==="EXPIRED"||lot.statusWord==="EXPIRING"?day[3]+"/":"")+day[2]+"/"+day[1];
};
/** No usable answer came back, so the stores may have done it: the same command id must be sent again. */
const noAnswer=(e:unknown)=>!(e instanceof OperationsError)||e.status>=500||e.message==="operations_unavailable";
/** The last day of "This week" (Sunday), from the hospital's own day. */
const endOfWeek=(iso:string)=>{const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+(7-d.getUTCDay())%7);return d.toISOString().slice(0,10);};

type FormKind="count"|"receive"|"discard"|null;
export function Reagents({t}:{t:LabPageText}){
 const {lang,t:lt}=useLab();
 useFacilityProfile();
 const stock=useLabStock();
 // The stores decide who counts and who records a delivered batch. A job without the right is not offered a form that can only be refused.
 const mayCount=useMayRead("stockCount"),mayReceive=useMayRead("stockReceive"),storesOn=useModuleOn("M22");
 /** One command id per intent, kept until the stores answer: trying again after a lost reply never records twice. */
 const cmds=useRef(commandIds(()=>uuidV4())).current;
 const [form,setForm]=useState<FormKind>(null),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[done,setDone]=useState(false);
 const [lotKey,setLotKey]=useState(""),[counted,setCounted]=useState("");
 const [itemId,setItemId]=useState(""),[lotNumber,setLotNumber]=useState(""),[expiry,setExpiry]=useState(""),[supplier,setSupplier]=useState("");
 const [reason,setReason]=useState(""),[witness,setWitness]=useState("");
 const lots=stock.lots??[];
 // Every laboratory item of the stores, by the hospital's own words (setting m11.reagent_store_categories).
 const items=stock.labItems??[];
 // The stores' expiry report leaves out a lot without an expiry date, so an item with no line here is named instead of being hidden.
 const undated=items.filter(r=>!lots.some(l=>l.itemId===s(r.id))).map(r=>s((r.fields as Row)?.title)||s((r.fields as Row)?.sku)).filter(Boolean);
 const picked=lots.find(l=>lotKey===l.itemId+"|"+l.lot+"|"+l.bin);
 const open=(kind:FormKind,key="")=>{setForm(kind);setLotKey(key);setErr("");setDone(false);setCounted("");setReason("");setWitness("");};
 const fail=(e:unknown)=>setErr(noAnswer(e)?t.rgNoReply:t.rgErrOps);
 /** Records a counted quantity for one lot and place in the stock service. The same count keeps its id while no answer came. */
 const submitCount=async()=>{
  if(!picked||!/^\d+$/.test(counted.trim())){setErr(t.rgCounted);return;}
  setBusy(true);setErr("");
  const body={lot:picked.lot,bin:picked.bin,countedOnHand:Number(counted.trim())},intent={item:picked.itemId,...body};
  try{
   await call("integrations/M22/stock-counts/"+picked.itemId,{method:"POST",body:{...body,commandId:cmds.id("count",intent)}});
   cmds.done("count",intent);
   setDone(true);setForm(null);stock.reload();
  }catch(e){if(!noAnswer(e))cmds.done("count",intent);fail(e);}finally{setBusy(false);}
 };
 /** Adds a received lot, with its number, expiry date and supplier reference. */
 const submitReceive=async()=>{
  if(!itemId||!lotNumber.trim()){setErr(t.rgLotNumber);return;}
  setBusy(true);setErr("");
  try{
   await call("M22/stores/items/"+itemId+"/lots",{method:"POST",body:{lot:lotNumber.trim(),expiryDate:expiry||null,supplierRef:supplier.trim()||null}});
   setDone(true);setForm(null);stock.reload();
  }catch(e){fail(e);}finally{setBusy(false);}
 };
 /** Discards a lot: a reason and a witness are required, and the stock service receives a zero count and a write-off made from it. */
 const submitDiscard=async()=>{
  if(!picked||!reason.trim()||!witness.trim()){setErr(t.rgReason+" · "+t.rgWitness);return;}
  setBusy(true);setErr("");
  const zero={lot:picked.lot,bin:picked.bin,countedOnHand:0},intent={item:picked.itemId,...zero};
  try{
   // Two commands: the zero count, then the write-off proposed from it. The count keeps its id until both are answered, so trying again
   // after the second one failed returns the same count and never makes another.
   let count:Row;
   try{count=await call<Row>("integrations/M22/stock-counts/"+picked.itemId,{method:"POST",body:{...zero,commandId:cmds.id("discard-count",intent)}});}
   catch(e){if(!noAnswer(e))cmds.done("discard-count",intent);throw e;}
   if(!s(count.countId)){setErr(t.rgErrOps+" "+t.rgCountNote);return;}
   const proposal={reasonCode:"EXPIRED_WRITE_OFF",narrative:(reason.trim()+" — "+witness.trim()).slice(0,500)},second={count:s(count.countId),...proposal};
   try{await call("M22/stores/stock-counts/"+s(count.countId)+"/adjustment",{method:"POST",body:{...proposal,commandId:cmds.id("discard-adjust",second)}});}
   catch(e){if(!noAnswer(e))cmds.done("discard-adjust",second);setErr(t.rgDiscardHalf);return;}
   cmds.done("discard-count",intent);cmds.done("discard-adjust",second);
   setDone(true);setForm(null);stock.reload();
  }catch(e){fail(e);}finally{setBusy(false);}
 };
 // ---- drawn "Request from store": one item asked from the hospital store through the stock request system (M22), which decides who may ask.
 const [asking,setAsking]=useState(false),[units,setUnits]=useState<RequestUnit[]|null>(null),[extra,setExtra]=useState<{id:string;title:string}[]>([]);
 const [rq,setRq]=useState({item:"",unit:"",quantity:"",needed:"week",note:""}),[rqErr,setRqErr]=useState(""),[sent,setSent]=useState("");
 // The laboratory's own items; the department catalogue only when this person may not read the stores' item list.
 const requestItems=useMemo(()=>[...new Map([...(stock.lots??[]).map(l=>({id:l.itemId,title:l.title})),...items.map(r=>({id:s(r.id),title:s((r.fields as Row)?.title)})),...extra].filter(x=>x.id).map(x=>[x.id,x])).values()]
  .sort((a,b)=>a.title.localeCompare(b.title)),[stock.lots,items,extra]);
 const refusal=(e:unknown)=>refusalText(lang,failure(e).code);
 /** Switched off by the hospital (m22.laboratory.mayRequestStock), or no department at all. */
 const [askOff,setAskOff]=useState(false),noUnit=()=>askOff?refusalText(lang,"laboratory_stock_requests_off"):t.rgNoUnit;
 const ask=(item="")=>{
  setRq({item,unit:units?.length===1?units[0].unitCode:"",quantity:"",needed:"week",note:""});setRqErr("");setSent("");setAsking(true);
  if(!units)getRequestUnits().then(all=>{const list=askingUnits(all);setUnits(list);setAskOff(all.length>0&&!list.length);if(list.length===1)setRq(x=>({...x,unit:x.unit||list[0].unitCode}));if(!list.length)setRqErr(all.length?refusalText(lang,"laboratory_stock_requests_off"):t.rgNoUnit);},e=>setRqErr(refusal(e)));
  else if(!units.length)setRqErr(noUnit());
  if(!item&&!requestItems.length)getCatalogue().then(list=>setExtra(list.map(x=>({id:x.stockItemId,title:x.title}))),e=>setRqErr(refusal(e)));
 };
 /** Asks the stock office for reagents in a unit the item really has. */
 const submitRequest=async()=>{
  const quantity=Number(rq.quantity);
  if(!rq.item||!Number.isInteger(quantity)||quantity<1){setRqErr(t.rgRequestNeed);return;}
  if(!rq.unit){setRqErr(units&&!units.length?noUnit():t.rgUnitAsking);return;}
  const today=facilityToday();
  // The service needs a reason; the drawn note is optional, so an empty note says what the request is.
  const body={unitCode:rq.unit,neededBy:rq.needed==="today"?today:endOfWeek(today),priority:"ROUTINE" as const,reason:rq.note.trim()||t.rgRequestDefault,lines:[{stockItemId:rq.item,quantity}],submit:true};
  setBusy(true);setRqErr("");
  try{
   const made=await createRequest({...body,commandId:cmds.id("request",body)});
   cmds.done("request",body);setAsking(false);setSent(made.requestNo);
  }catch(e){if(!noAnswer(e))cmds.done("request",body);setRqErr(refusal(e));}finally{setBusy(false);}
 };
 const input=(id:string,label:string,value:string,onChange:(e:{target:{value:string}})=>void,extra:Record<string,unknown>={})=>
  <div key={id}><label htmlFor={id}>{label}</label><DateInput id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/></div>;
 const lotSelect=(id:string)=> <div><label htmlFor={id}>{t.rgLot}</label>
  <select id={id} className={css.input} value={lotKey} onChange={e=>setLotKey(e.target.value)}>
   <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>
   {lots.map(l=><option key={l.itemId+l.lot+l.bin} value={l.itemId+"|"+l.lot+"|"+l.bin}>{l.title} · {l.lot} · {l.bin} · {l.onHand}</option>)}
  </select></div>;
 return <div className={css.page}>
  <div className={css.bar}>
   {mayCount&&<button type="button" className={css.chip} disabled={busy||!lots.length} onClick={()=>open("count",lotKey)}><ClipboardCheck aria-hidden="true"/>{t.stockCount}</button>}
   {/* What the store sent is confirmed on the laboratory's own requests; recording a new batch belongs to who receives for the stores. */}
   {mayReceive?<button type="button" className={css.chip} disabled={busy} onClick={()=>open("receive")}><PackagePlus aria-hidden="true"/>{t.receiveDelivery}</button>
    :storesOn&&<Link className={css.chip} href={STOCK_REQUESTS}><PackagePlus aria-hidden="true"/>{t.receiveDelivery}</Link>}
   <span className={css.spacer}/>
   {storesOn&&<button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} aria-haspopup="dialog" onClick={()=>ask()}><Send aria-hidden="true"/>{t.requestFromStore}</button>}
  </div>
  <p className={css.hint} style={{marginBlock:8}}>{t.rgMarkerNote}</p>
  {done&&<p className={css.okNote} role="status">{lt.saved}</p>}
  {sent&&<p className={css.okNote} role="status">{t.rgRequestSent} <Link href={"/workforce/stock-requests/"+sent}>{sent}</Link></p>}
  <SidePanel open={asking} onClose={()=>setAsking(false)} title={t.requestFromStore} closeLabel={t.close}>
   <label htmlFor="rq-item">{t.rgItem}</label>
   <select id="rq-item" className={css.input} value={rq.item} onChange={e=>setRq({...rq,item:e.target.value})}>
    <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>{requestItems.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select>
   {units&&units.length>1&&<><label htmlFor="rq-unit">{t.rgUnitAsking}</label>
    <select id="rq-unit" className={css.input} value={rq.unit} onChange={e=>setRq({...rq,unit:e.target.value})}>
     <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>{units.map(u=><option key={u.unitCode} value={u.unitCode}>{u[lang]}</option>)}</select></>}
   {input("rq-qty",t.rgQuantity,rq.quantity,e=>setRq({...rq,quantity:e.target.value}),{type:"number",min:1,step:1,inputMode:"numeric"})}
   <label htmlFor="rq-when">{t.rgNeeded}</label>
   <select id="rq-when" className={css.input} value={rq.needed} onChange={e=>setRq({...rq,needed:e.target.value})}><option value="week">{t.periods.week}</option><option value="today">{t.periods.today}</option></select>
   {input("rq-note",t.rgNote,rq.note,e=>setRq({...rq,note:e.target.value}),{maxLength:500})}
   {rqErr&&<p className={css.err} role="alert">{rqErr}</p>}
   <div className={f.acts}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void submitRequest()}><Send aria-hidden="true"/>{t.rgSendRequest}</button>
    <Link className={css.chip} href={STOCK_NEW}>{t.rgFullRequest}</Link></div>
  </SidePanel>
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
    <div><label htmlFor="rg-item">{t.rgItem}</label>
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
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy||!itemId} onClick={()=>void submitReceive()}><PackagePlus aria-hidden="true"/>{t.rgAddToStock}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setForm(null)}>{t.cancel}</button></div>
  </div>}
  {form==="discard"&&picked&&<div className={css.formBox} aria-label={t.rgDiscardTitle}>
   <h3 className={css.secTitle}>{t.rgDiscardTitle}</h3>
   <p className={css.hint}><b>{picked.title} · {t.rgLot} {picked.lot} · {t.rgExpiry} {whenDay(picked.expiryDate)}</b></p>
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
  {/* Being read, refused, failed and empty each have their own words: a refused read is never an empty shelf. */}
  {!stock.lots?stock.problem==="denied"?<EmptyLine kind="denied">{t.rgDenied}</EmptyLine>:<ReadLine failed={stock.problem==="failed"} reload={stock.reload} words={t.rgFailedRead}/>
   :lots.length?<div>{lots.map(l=>{
    const [tone,word]=statusOf(l,t),key=l.itemId+"|"+l.lot+"|"+l.bin;
    return <DrawnRow key={key} c="1fr 120px 130px 110px 130px 150px" children={[
     <b key="n" title={[l.sku,l.bin].filter(Boolean).join(" · ")}>{l.title}</b>,
     <span key="l">{t.rgLot} {l.lot}</span>,
     <span key="q">{l.onHand}{l.unit?" "+l.unit:""}</span>,
     <span key="s" className={css.pill+" "+tone}>{word}</span>,
     <span key="e">{t.rgExp} {expiryText(l)}</span>,
     l.statusWord==="EXPIRED"&&mayCount
      ?<button key="a" type="button" className={css.chip} disabled={busy} onClick={()=>open("discard",key)}><Trash2 aria-hidden="true"/>{t.rgDiscard}</button>
      :<button key="a" type="button" className={css.chip} disabled={busy} aria-haspopup="dialog" onClick={()=>ask(l.itemId)}><Send aria-hidden="true"/>{t.rgRequestMore}</button>]} />;
   })}</div>
   :<EmptyLine>{t.rgNoStock}</EmptyLine>}
  {stock.problem&&stock.lots&&<StaleLine reload={stock.reload}/>}
  {stock.lots&&stock.lowUnread&&<p className={css.hint} role="status">{t.rgLowUnread}</p>}
  {stock.lots&&stock.partial&&<p className={css.hint} role="status">{t.rgPartial}</p>}
  {stock.lots&&!stock.partial&&undated.length>0&&<p className={css.hint}>{t.rgUndated} {undated.join(", ")}.</p>}
 </div>;
}

// ---------------- Reports ----------------
type ReportTable={head:string[];rows:string[][];note?:string;/** The drawn Total row, last. */total?:string[]};
const sum=(list:Row[],key:string)=>list.reduce((n,r)=>n+(Number(r[key])||0),0);
export function Reports({t}:{t:LabPageText}){
 const {lang,get,t:lt}=useLab();
 const facility=useFacilityProfile();
 const [period,setPeriod]=useState<"today"|"week"|"month">("today");
 const [report,setReport]=useState(0);
 const [section,setSection]=useState("");
 // Drawn From, To and Section: chosen hospital days, both included; empty means the period button decides.
 const [range,setRange]=useState(NO_RANGE);
 const ranged=Boolean(range.from&&range.to);
 /** The days in the two boxes: the chosen ones, or those of the period button, so the page opens on today's hospital date as drawn. */
 const shown=ranged?range:periodDays(period,facilityToday());
 const [data,setData]=useState<Row|null>(null),[failed,setFailed]=useState(false);
 const [printedAt,setPrintedAt]=useState(""),[previewAt,setPreviewAt]=useState("");
 const model=usePrintLetterhead(lang,!!(printedAt||previewAt));
 const testNames=useTestNames();
 // The section of each test, from the hospital's own active test list.
 const [sectionOf,setSectionOf]=useState<Record<string,string>>({});
 useEffect(()=>{if(report!==1)return;let live=true;
  void get<{versions:Row[]}>("config/TEST",true).then(r=>{if(live&&r)setSectionOf(Object.fromEntries(rows(r.versions).filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),s(v.sectionCode)])));});
  return()=>{live=false;};},[report,get]);
 // The quality control report names each analyser as the equipment page does; the code stands only while the register is not read.
 const [analyserNames,setAnalyserNames]=useState<Record<string,string>>({});
 useEffect(()=>{if(report!==7)return;let live=true;
  void get<{analyzers:Row[]}>("analyzers",true).then(r=>{if(live&&r)setAnalyserNames(Object.fromEntries(rows(r.analyzers).filter(a=>s(a.display)).map(a=>[s(a.analyzerCode),s(a.display)])));});
  return()=>{live=false;};},[report,get]);
 // Drawn "prepared by": the signed-in person's own staff record; left out when there is none.
 const [person,setPerson]=useState("");
 useEffect(()=>{let live=true;
  void hrCall<{linked?:boolean;employment?:{givenName?:string|null;familyName?:string|null}}>("GET","me/profile").then(r=>{
   if(live&&r.ok&&r.data?.linked)setPerson([r.data.employment?.givenName,r.data.employment?.familyName].filter(Boolean).join(" "));});
  return()=>{live=false;};},[]);
 const stock=useLabStock();
 const load=useCallback(async()=>{
  const r=await get<Row>(ranged?"reports/range/"+range.from+"_"+range.to+(range.sec?"/"+range.sec:""):"reports/"+period,true);
  if(r&&typeof r==="object"){setData(r);setFailed(false);}else{setData(null);setFailed(true);}
 },[get,period,range,ranged]);
 useEffect(()=>{void load();},[load]);
 // The same totals for the period before: yesterday, the same days of last week or month, or as many days just before the chosen dates.
 const beforeDays=periodBefore(ranged?{preset:"own",from:range.from,to:range.to}:{preset:period,from:"",to:""},shown),beforeKey=beforeDays?beforeDays.from+"_"+beforeDays.to+(range.sec?"/"+range.sec:""):"";
 const [earlier,setEarlier]=useState<{key:string;totals:Row}|null>(null);
 useEffect(()=>{if(!beforeKey)return;let live=true;
  void get<Row>("reports/range/"+beforeKey,true).then(r=>{if(live)setEarlier(r&&typeof r==="object"&&r.totals?{key:beforeKey,totals:r.totals as Row}:null);});
  return()=>{live=false;};},[get,beforeKey]);
 // Money (drawn Tests billed, Paid, Free programmes): billing's own narrow read GET lab-money for the same window as the laboratory figures.
 const [money,setMoney]=useState<Row[]|null|"refused">(null);
 useEffect(()=>{
  const from=s(data?.periodStart),to=s(data?.periodEnd);if(report!==9||!from||!to)return;let live=true;
  void billingCall<Row[]>("GET","lab-money",{query:{from,to}}).then(r=>{if(live)setMoney(r.ok&&Array.isArray(r.data)?r.data:"refused");});
  return()=>{live=false;};
 },[report,data]);
 const amount=(minor:unknown,row:Row)=>{const m=Number(minor),c=s(row.currency);if(!Number.isFinite(m))return "—";let dp=0;try{dp=new Intl.NumberFormat("en",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits??0;}catch{dp=0;}
  return formatMinor(Math.round(m),dp,s(lang==="fr"?row.currencyNameFr:row.currencyNameEn)||c,lang==="fr"?"fr":"en");};
 useEffect(()=>{
  if(!printedAt)return;
  document.body.dataset.labPrint="reports";
  // A PDF saved from the print window takes the page title as its file name.
  const title=document.title;document.title=t.reportNames[report]+" "+facilityToday();
  const done=()=>{delete document.body.dataset.labPrint;document.title=title;setPrintedAt("");};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>void printWithRelease({documentKind:"LAB_STOCK_REPORT",documentRef:""}));
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.labPrint;document.title=title;};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[printedAt]);
 const totals=(data?.totals??{}) as Row;
 const byTest=rows(data?.byTest);
 const byType=rows(data?.bySpecimenType);
 const patientIds=[...rows(data?.rejected),...rows(data?.critical),...rows(data?.pending)].map(r=>s(r.patientId));
 const patient=usePatientNames(patientIds);
 const staff=useStaffNames();
 // A person who is no longer (or not) in the staff register is named by a reference, never by a dash: the reader sees who did it.
 const staffName=(id:unknown)=>s(id)?registeredName(staff,s(id),lang):"—";
 const statTarget=Number(data?.statTurnaroundMinutes);
 const oneCurrency=Array.isArray(money)&&new Set(money.map(r=>s(r.currency))).size===1;
 const build=():ReportTable=>{
  switch(report){
   case 0:{
    // Shares are of all samples of the period, whichever type is shown.
    const total=sum(byType,"requested"),share=(n:number)=>total?Math.round(n/total*100)+" %":"—";
    const list=byType.filter(r=>!section||s(r.specimenTypeCode)===section);
    return {note:t.repSectionNote,head:[t.repSpecimenType,t.repRequested,t.repReceived,t.repRejected,t.repMedian,t.repShare],
     rows:list.map(r=>[plainCode(s(r.specimenTypeCode),lang)||"—",num(r.requested),num(r.received),num(r.rejected),minutes(r.medianReceiptToReleaseMinutes,lang),share(Number(r.requested)||0)]),
     total:list.length?[t.repTotal,num(sum(list,"requested")),num(sum(list,"received")),num(sum(list,"rejected")),section?"—":minutes(totals.medianReceiptToReleaseMinutes,lang),share(sum(list,"requested"))]:undefined};}
   case 1:return {head:[t.cols.code,t.cols.test,t.cols.section,t.repDone,t.repAbnormal,lt.flags.CRITICAL,t.repNotDone,t.repOrdered,t.repEntered],
    // The drawn seven columns first (done = validated); ordered and entered, which the report already gave, stay at the end.
    rows:byTest.map(r=>[s(r.testCode),testNames(r.testCode),sectionOf[s(r.testCode)]?plainCode(sectionOf[s(r.testCode)],lang):"—",num(r.verified),num(r.abnormal),num(r.critical),num(r.notDone),num(r.ordered),num(r.entered)])};
   case 2:return {head:[t.repPriority,t.repOrdered,t.repStageReqCollect,t.repStageCollectReceive,t.repStageReceiveResult,t.repStageResultVerify,t.repStageVerifyRelease,t.repStageTotal,t.repWithinTarget],
    rows:rows(data?.timeByPriority).map(r=>[plainCode(s(r.priority),lang),num(r.orders),minutes(r.requestToCollectMinutes,lang),minutes(r.collectToReceiveMinutes,lang),minutes(r.receiveToResultMinutes,lang),minutes(r.resultToVerifyMinutes,lang),minutes(r.verifyToReleaseMinutes,lang),minutes(r.totalMinutes,lang),r.withinTargetPct==null?"—":num(r.withinTargetPct)+" %"])};
   case 3:return {head:[t.repTime,lt.accession,t.repSpecimenType,t.repReason,t.repPatient,t.repRejectedBy,t.repCollectedAgain],
    rows:rows(data?.rejected).map(r=>[when(r.rejectedAt),s(r.accessionNo)||"—",plainCode(s(r.specimenTypeCode),lang)||"—",plainCode(s(r.reasonCode),lang)||"—",patient(r.patientId),staffName(r.rejectedBy),r.recollectedAt?when(r.recollectedAt):"—"])};
   case 4:return {head:[t.repTime,t.repPatient,t.cols.test,t.resultCols.result,t.repDoctorReached,t.repAttempts,t.repReadBack,t.repAckTime,t.repEscalated],
    rows:rows(data?.critical).map(r=>{
     const ack=r.acknowledgedAt&&r.criticalAt?minutes((Date.parse(s(r.acknowledgedAt))-Date.parse(s(r.criticalAt)))/60000,lang):"—";
     return [when(r.criticalAt),patient(r.patientId),testNames(r.testCode),
      [plainCode(s(r.analyteCode),lang),s(r.valueNumeric)||s(r.valueText),s(r.unit),plainCode(s(r.interpretation),lang)].filter(Boolean).join(" "),
      staffName(r.recipientId),num(r.attempts),r.readBackConfirmed===true?t.repYes:t.repNo,ack,r.escalatedAt?when(r.escalatedAt):"—"];})};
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
    rows:list.map(r=>[analyserNames[s(r.analyzerCode)]??s(r.analyzerCode),num(r.runs),num(r.passed),num(r.warnings),num(r.failed),s(r.actionTaken)||"—"]),note:list.length?"":t.repNoQc};}
   case 8:return {note:t.repReagentNote,head:[t.repReagent,t.rgLot,t.repOpening,t.repReceivedStock,t.repUsed,t.repDiscarded,t.repLeft,t.rgExpiry,t.repDaysLeft],
    // Days left means days of stock. The stores give no use per day, so it stays a dash: days to expiry would read as a wrong forecast.
    rows:(stock.lots??[]).map(l=>[l.title,l.lot||"—","—","—","—","—",num(l.onHand),whenDay(l.expiryDate),"—"])};
   default:return Array.isArray(money)
    ?{note:money.length?"":t.repMoneyNone,head:[t.cols.test,t.repTestsBilledMoney,t.repAmount,t.repPaid,t.repFreeProgrammes],
      rows:money.map(r=>[s(r.description)||s(r.chargeCode),num(r.testsBilled),amount(r.billedMinor,r),amount(r.paidMinor,r),num(r.freeTests)]),
      // Amounts are added only when every line is in the same currency.
      total:money.length?[t.repTotal,num(sum(money,"testsBilled")),oneCurrency?amount(sum(money,"billedMinor"),money[0]):"—",oneCurrency?amount(sum(money,"paidMinor"),money[0]):"—",num(sum(money,"freeTests"))]:undefined}
    :{note:t.repMoneyNote,head:[t.cols.test,t.repTestsBilled,t.repAmount],
    rows:byTest.map(r=>[testNames(r.testCode),num(r.verified),"—"]),total:byTest.length?[t.repTotal,num(sum(byTest,"verified")),"—"]:undefined};
  }
 };
 // The service lists at most 500 lines but counts them all: a shorter list says so, on screen, on paper and in the export.
 const listed=report===3?rows(data?.rejected).length:report===5?rows(data?.pending).length:0,known=report===3?sum(rows(data?.rejectedReasons),"samples"):report===5?Number(data?.pendingTotal)||0:0;
 const cutNote=known>listed?(lang==="fr"?`Cette liste montre ${listed} lignes sur ${known}.`:`This list shows ${listed} of ${known} lines.`):"";
 const built=build(),table=cutNote?{...built,note:cutNote}:built;
 // Reagent use is built from the stores: until they were read there is nothing to show, print or save, and it is never shown as an empty shelf.
 const stockUnread=report===8&&!stock.lots,ready=Boolean(data)&&!stockUnread;
 const nothing=stockUnread?stock.problem==="denied"?<EmptyLine inside kind="denied">{t.rgDenied}</EmptyLine>:<ReadLine inside failed={stock.problem==="failed"} reload={stock.reload} words={t.rgFailedRead}/>
  :!table.rows.length&&<EmptyLine inside>{t.noRows}</EmptyLine>;
 // Drawn under Daily summary, on screen, on paper and in the export: where the requests of the period came from.
 const origins=rows(data?.byRequestingUnit);
 const origin:ReportTable|null=report===0&&origins.length?{head:[t.repWhereFrom,t.repOrdered,t.repVerified],rows:origins.map(r=>[s(r.requestingUnit)||t.repNotRecorded,num(r.orders),num(r.verified)]),
  total:[t.repTotal,num(sum(origins,"orders")),num(sum(origins,"verified"))]}:null;
 const words=lang==="fr"?"fr" as const:"en" as const,was=earlier&&earlier.key===beforeKey?earlier.totals:null,count=(x:Row,k:string)=>typeof x[k]==="number"?x[k] as number:null;
 // Charts of the report on screen, from the rows of the same table: each chart also gives its numbers as a table.
 const pairs=(list:Row[],name:(r:Row)=>string,key:string)=>list.map(r=>[name(r),Number(r[key])||0] as [string,number]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
 const words2=(en:string,fr:string)=>lang==="fr"?fr:en,typeName=(r:Row)=>plainCode(s(r.specimenTypeCode),lang)||"—";
 const charts:Breakdown[]=!data?[]:report===0?[{key:"type",title:words2("Requested by type of sample","Demandes par type de prélèvement"),rows:pairs(byType,typeName,"requested")},{key:"unit",title:t.repWhereFrom,rows:pairs(rows(data.byRequestingUnit),r=>s(r.requestingUnit)||t.repNotRecorded,"orders")}]
  :report===1?[{key:"tests",title:words2("Tests done","Analyses faites"),rows:pairs(byTest,r=>testNames(r.testCode),"verified")},{key:"abn",title:t.repAbnormal,rows:pairs(byTest,r=>testNames(r.testCode),"abnormal")}]
  :report===3?[{key:"why",title:words2("Rejected samples by reason","Prélèvements rejetés par motif"),rows:pairs(rows(data.rejectedReasons),r=>plainCode(s(r.reasonCode),lang)||"—","samples")}]
  :report===5?[{key:"step",title:words2("Waiting by step","En attente par étape"),rows:countRows(rows(data.pending),r=>t.steps[s(r.status)]??plainCode(s(r.status),lang)),note:cutNote||undefined}]:[];
 const all=(x:ReportTable)=>x.total?[...x.rows,x.total]:x.rows;
 /** The drawn line under a report, also printed: hospital, laboratory, report, period, who prepared it. */
 const windowWords=ranged?t.from+" "+range.from+" "+t.to.toLowerCase()+" "+range.to+(range.sec?" · "+plainCode(range.sec,lang):""):t.periods[period];
 const signature=[facility.values.hospitalName,t.preparedFor,t.reportNames[report],windowWords,person?t.repPreparedBy.toLowerCase()+" "+person:""].filter(Boolean).join(" · ");
 const csv=()=>{
  const esc=(v:string)=>`"${v.replaceAll('"','""')}"`;
  const body="\uFEFF"+[table.head,...all(table),...(cutNote?[[cutNote]]:[]),...(origin?[[],origin.head,...all(origin)]:[])].map(r=>r.map(esc).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=`laboratory-${ranged?range.from+"_"+range.to:period}-${report+1}.csv`;a.click();URL.revokeObjectURL(url);
 };
 const totalRow=(x:ReportTable)=>x.total&&<tr>{x.total.map((c,j)=><td key={j}><b>{c}</b></td>)}</tr>;
 const sections=[...new Set(byType.map(r=>s(r.specimenTypeCode)).filter(Boolean))];
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={t.repWindow}>
   {(["today","week","month"] as const).map(p=><button key={p} type="button" className={css.chip} aria-pressed={!ranged&&period===p} onClick={()=>{setPeriod(p);setRange(NO_RANGE);}}>{t.periods[p]}</button>)}
   <DateInput type="date" className={css.input} aria-label={lang==="fr"?"Du":"From"} max={facilityToday()} value={shown.from} onChange={e=>setRange(changeDay(range,shown,"from",e.target.value))}/>
   <DateInput type="date" className={css.input} aria-label={lang==="fr"?"Au":"To"} value={shown.to} onChange={e=>setRange(changeDay(range,shown,"to",e.target.value))}/>
   <select className={css.input} aria-label={t.cols.section} value={range.sec} onChange={e=>setRange({from:shown.from,to:shown.to,sec:e.target.value})}>
    <option value="">{lang==="fr"?"Toutes les sections":"All sections"}</option>{(Array.isArray(data?.sections)?data.sections as string[]:range.sec?[range.sec]:[]).map(x=><option key={x} value={x}>{plainCode(x,lang)}</option>)}</select>
   <span className={css.spacer}/>
   <button type="button" className={css.chip} disabled={!ready} aria-haspopup="dialog" onClick={()=>setPreviewAt(new Date().toISOString())}><Printer aria-hidden="true"/>{t.print}</button>
   {/* The browser makes the PDF: this goes straight to its print window. */}
   <button type="button" className={css.chip} disabled={!ready||!!printedAt} title={t.repPdfHint} onClick={()=>setPrintedAt(new Date().toISOString())}><FileDown aria-hidden="true"/>{t.pdf}</button>
   <button type="button" className={css.chip} disabled={!ready} title={t.repCsv} onClick={csv}><Download aria-hidden="true"/>{t.excel}</button>
  </div>
  <div className={css.bar} role="group" aria-label={t.title.reports}>
   {t.reportNames.map((n,i)=><button key={n} type="button" className={i===4?css.chip+" "+css.chipCrit:css.chip} aria-pressed={report===i} onClick={()=>setReport(i)}>{n}</button>)}
  </div>
  {report===0&&sections.length>1&&<div className={css.bar}>
   <label htmlFor="rep-section">{t.repSection}</label>
   <select id="rep-section" className={css.input} value={section} onChange={e=>setSection(e.target.value)}>
    <option value="">{t.repAllTypes}</option>{sections.map(code=><option key={code} value={code}>{plainCode(code,lang)}</option>)}
   </select></div>}
  {!data?<ReadLine failed={failed} reload={()=>void load()}/>
   :<>
    {report===0&&<ReportFigures lang={words} figures={[{key:"requested",label:t.reportTiles[0],value:count(totals,"requested"),before:was&&count(was,"requested")},{key:"released",label:t.reportTiles[1],value:count(totals,"released"),before:was&&count(was,"released")},
     {key:"median",label:t.reportTiles[2],value:minutes(totals.medianReceiptToReleaseMinutes,lang),note:was?(lang==="fr"?"Période précédente : ":"Period before: ")+minutes(was.medianReceiptToReleaseMinutes,lang):undefined},
     {key:"rejected",label:t.reportTiles[3],value:count(totals,"rejected"),before:was&&count(was,"rejected")}]}/>}
    {report===0&&beforeDays&&<p className={css.hint}>{(lang==="fr"?"Comparé à : ":"Compared with: ")+rangeWords(beforeDays,words)}</p>}
    <DrawnTable label={t.reportNames[report]} head={table.head} note={nothing}>
     {table.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{j===0?<b>{c}</b>:c}</td>)}</tr>)}{totalRow(table)}
    </DrawnTable>
    {table.note&&<p className={css.hint}>{table.note}</p>}
    {charts.length>0&&<div data-lab-report-charts="">{charts.map(c=><ReportChart key={c.key} lang={words} chart={c}/>)}</div>}
    {origin&&<DrawnTable label={t.repWhereFrom} head={origin.head}>
     {origin.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{j===0?<b>{c}</b>:c}</td>)}</tr>)}{totalRow(origin)}
    </DrawnTable>}
   </>}
  <p className={css.foot}>{signature}</p>
  {(printedAt||previewAt)&&data&&(()=>{
   const stamp=printedAt||previewAt;
   const line=signature+` (${showTime(s(data.periodStart),{zone:true})} - ${showTime(s(data.periodEnd),{zone:true})})`;
   const sheet=(x:ReportTable)=><table><thead><tr>{x.head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{x.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}{totalRow(x)}</tbody></table>;
   const grid=<>{sheet(table)}{origin&&sheet(origin)}{table.note&&<p>{table.note}</p>}</>;
   const paper=<>
    <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/>
    <PrintTitle title={t.reportNames[report]} lang={lang} date={showTime(stamp,{zone:true})}/>
    <p>{line}</p>{grid}
    <PrintFooter model={model} lang={lang} printedAt={showTime(stamp,{zone:true})} printedBy={person||null}/>
   </>;
   return <>
    {previewAt&&<LabPaperPreview title={t.reportNames[report]} lang={lang} paper={paper} onClose={()=>setPreviewAt("")} printDisabled={!!printedAt} onPrint={()=>setPrintedAt(new Date().toISOString())}
     screen={<><h3>{t.reportNames[report]}</h3><p>{line}</p>{grid}</>}/>}
    {printedAt&&typeof document!=="undefined"&&createPortal(<div className="lab-print-root" lang={lang} aria-hidden="true"><article className="lab-print-sheet mc-lh-paper">{paper}</article></div>,document.body)}
   </>;
  })()}
 </div>;
}
