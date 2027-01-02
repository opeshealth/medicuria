"use client";
/**
 * The stock office Approval queue as drawn in 7-stock-office.html: "Everything waiting for your decision. Never your own records". Chips All,
 * Request, Purchase requisition, Adjustment, Stock count, Disposal; table Record, What, Asked by, Value, action.
 *
 * S341 (round 3, 21 December 2026): the list now comes from the stock office approvals read (GET M22/stores/office/approvals, m22:read).
 * That read already leaves out every record the signed-in person made (requests they asked for, requisitions they wrote, adjustments,
 * counts and disposals they asked for, deliveries they received), so the Approve button drawn in the row is never offered on one's own
 * record. Only the kinds the person's job may decide are listed (the service checks m22:approve and m21:approve, and for the decisions on stock, gifts, loans and the month the jobs the hospital picked in the control panel). The row
 * Approve button decides adjustments and disposals in place (POST .../decision, accept=true; the server checks independence again and
 * writes the audit row and outbox event in the same transaction). A request, a requisition, a count, an order or a delivery hold keeps its
 * worded "Review" button: the decision there needs the detail page (quantities can be reduced, a count is signed, a hold is inspected).
 * "Asked by" shows the person's name from the facility staff list; the value is the recorded cost in the recorded currency, never guessed.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {SquareCheck} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {uuidV4} from "../../lib/uuid";
import {officeRefusal} from "../../lib/stock-requests/labels";
import {useDates,useStockText} from "../stock-requests/shared";
import {Chips,Empty,Head,SearchBox,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";
import {StockShell} from "../stock-office/StockShell";
import {StockListPreview} from "../stock-office/StockHeadActions";
import {stockMoney,useStockRuleOff,useStockSettings,useStockUnitNames} from "../stock-office/StockOfficeShared";
import {ownReasons} from "../stock-office/stock-settings";
import {codeWord} from "../stock-office/stock-words";
import {useCurrencyNames} from "../../lib/currency-names";
import {rememberStockRecord,stockRecordName} from "../stock-office/stock-office-text";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {OFFICE_BASE} from "./StockRequestQueue";
import {stepHref,useOpenOnce,useOpenStep} from "../stock-office/open-step";
import {keepShown,staleWords} from "../stock-office/stock-start";

type Row=Record<string,unknown>;
/** The kinds the approvals read answers with (StockOfficeReadsService.approvals). */
type ReadKind="REQUEST"|"REQUISITION"|"ORDER"|"INSPECTION"|"ADJUSTMENT"|"COUNT"|"DISPOSAL"|"DONATION"|"LOAN"|"PERIOD";
type Item={key:string;kind:ReadKind;id:string;no:string;what:string;byId:string;at:string;href:string;value:string;urgent:boolean};
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
type Kind="ALL"|"REQUEST"|"REQUISITION"|"ADJUSTMENT"|"COUNT"|"DISPOSAL";
const KINDS:Kind[]=["ALL","REQUEST","REQUISITION","ADJUSTMENT","COUNT","DISPOSAL"];
const PER_PAGE=8;
const WORDS={
 en:{title:"Approval queue",sub:"Everything waiting for your decision. Never your own records",subAlone:"Everything waiting for your decision. Your own records are listed where one person may decide",kinds:{ALL:"All",REQUEST:"Request",REQUISITION:"Purchase requisition",ADJUSTMENT:"Adjustment",COUNT:"Stock count",DISPOSAL:"Disposal",ORDER:"Purchase order",INSPECTION:"Delivery inspection",DONATION:"Donation",LOAN:"Loan or consignment",PERIOD:"Month to sign"},
  cols:["Record","What","Asked by","Value",""],lines:(n:number)=>`${n} ${n===1?"line":"lines"}`,review:"Review",approve:"Approve",nothing:"Nothing waits for you",
  unread:"These records could not be read. This does not mean there are none.",someone:"Staff member",done:"Approved.",open:"Open"},
 fr:{title:"File d’approbation",sub:"Tout ce qui attend votre décision. Jamais vos propres dossiers",subAlone:"Tout ce qui attend votre décision. Vos propres dossiers y figurent là où une seule personne peut décider",kinds:{ALL:"Tout",REQUEST:"Demande",REQUISITION:"Demande d’achat",ADJUSTMENT:"Ajustement",COUNT:"Inventaire",DISPOSAL:"Élimination",ORDER:"Bon de commande",INSPECTION:"Contrôle de livraison",DONATION:"Don",LOAN:"Prêt ou dépôt",PERIOD:"Mois à signer"},
  cols:["Dossier","Objet","Demandé par","Valeur",""],lines:(n:number)=>`${n} ${n===1?"ligne":"lignes"}`,review:"Examiner",approve:"Approuver",nothing:"Rien n’attend votre décision",
  unread:"Ces dossiers n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.",someone:"Membre du personnel",done:"Approuvé.",open:"Ouvrir"},
};
/** Where each kind is decided. */
function hrefOf(kind:ReadKind,id:string,ref:string):string{
 return kind==="REQUEST"?OFFICE_BASE+"/"+ref:kind==="REQUISITION"?"/workforce/procurement/purchase-requisitions/"+id:kind==="ORDER"?"/workforce/procurement/purchase-orders/"+id
  :kind==="INSPECTION"?"/workforce/stores/receiving-queue":kind==="DONATION"?"/workforce/stores/donations":kind==="LOAN"?"/workforce/stores/loans-and-consignment":kind==="PERIOD"?"/workforce/stores/period-close":kind==="ADJUSTMENT"?"/workforce/stores/adjustments":kind==="COUNT"?"/workforce/stores/stock-counts/"+id:"/workforce/stores/disposal";
}
/** "Review" opens the approval form of a department request, and the inspection list of a delivery; the other records show their decision on their page. */
const reviewHref=(i:Item)=>i.kind==="REQUEST"||i.kind==="INSPECTION"?stepHref(i.href,"next"):i.href;
/** The service refers to these by a piece of their internal number: here they are named by place and date. */
const NAMED_BY_PLACE:ReadonlySet<ReadKind>=new Set<ReadKind>(["ADJUSTMENT","COUNT","DISPOSAL"]);
/** The decision address of the kinds decided in the row (both POST {accept, commandId}; the server refuses one's own record). */
const decisionPath=(kind:ReadKind,id:string)=>kind==="ADJUSTMENT"?"M22/stores/adjustments/"+id+"/decision":kind==="DISPOSAL"?"M22/stores/office/disposals/"+id+"/decision":null;

/** Everything in the stores that waits for an approval, in one list. */
export function StockApprovalQueue(){
 useCurrencyNames();
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();const staff=useStaffNames();
 /** Where the hospital lets the person who asked also decide, the service lists their own records here too. */
 const ownRules=[useStockRuleOff("adjustment_needs_second_person"),useStockRuleOff("stock_count_needs_second_person"),useStockRuleOff("stock_exit_needs_second_person"),
  useStockRuleOff("stock_request_needs_second_person"),useStockRuleOff("stock_check_needs_second_person")],ownListed=ownRules.includes(true);
 const [rows,setRows]=useState<{state:"loading"}|{state:"failed"}|{state:"ok";value:Row[];stale?:boolean}>({state:"loading"});
 const [kind,setKind]=useState<Kind>("ALL"),[q,setQ]=useState(""),[page,setPage]=useState(1);
 const [busy,setBusy]=useState<string|null>(null),[note,setNote]=useState<{key:string;text:string;bad:boolean}|null>(null);
 const load=useCallback((again=false)=>{
  setRows(r=>r.state==="ok"?r:{state:"loading"});
  call<Row>("M22/stores/office/approvals").then(v=>setRows({state:"ok",value:Array.isArray(v?.items)?v.items as Row[]:[]}),e=>setRows(o=>{const s=e instanceof OperationsError?e.status:0;return again&&s!==401&&s!==403?keepShown(o,{state:"failed"}):{state:"failed"};}));
 },[]);
 useEffect(()=>load(),[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load(true);},30000);return ()=>clearInterval(id);},[load]);
 const name=useCallback((id:string)=>{if(!id)return "—";const p=colleague(staff,id);return p?.displayName??w.someone;},[staff,w]);
 const unitName=useStockUnitNames(true,lang),settings=useStockSettings();
 /** The reason in words: the hospital's own words first, then the shipped ones. The reason of a disposal is a sentence somebody wrote: it stays as written. */
 const reasonOf=useCallback((k:ReadKind,v:string)=>!v||k==="DISPOSAL"||k==="DONATION"||k==="LOAN"?v:(k==="ADJUSTMENT"?ownReasons(settings,lang==="fr")?.find(o=>o[0]===v)?.[1]:undefined)??codeWord(v,lang),[settings,lang]);
 const all=useMemo(()=>rows.state==="ok"?rows.value:[],[rows]);
 const items=useMemo<Item[]>(()=>all.map((r,i)=>{const k=s(r.kind) as ReadKind,id=s(r.id),ref=!NAMED_BY_PLACE.has(k)&&s(r.reference)||stockRecordName(r,s(r.since)?when(s(r.since)):"");
  const what=[k==="REQUEST"?unitName(s(r.what)):s(r.what),k==="REQUEST"&&r.lines!=null?w.lines(Number(r.lines)||0):"",s(r.lot),r.quantity!=null?s(r.quantity):"",reasonOf(k,s(r.reason))].filter(Boolean).join(" · ");
  return {key:k+id+i,kind:k,id,no:ref,what:what||"—",byId:s(r.askedBy),at:s(r.since),href:hrefOf(k,id,ref),urgent:r.urgent===true,
   value:r.valueMinor!=null&&s(r.valueMinor)!==""?stockMoney(Number(r.valueMinor),s(r.currency)||null,lang):"—"};}),[all,w,lang,when,unitName,reasonOf]);
 const shown=useMemo(()=>{const n=q.trim().toLowerCase();return items.filter(i=>(kind==="ALL"||i.kind===kind)&&(!n||[i.no,i.what,name(i.byId)].join(" ").toLowerCase().includes(n)));},[items,kind,q,name]);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(page,pages);
 const chips=KINDS.map(k=>({key:k,label:w.kinds[k],count:rows.state==="ok"?(k==="ALL"?items.length:items.filter(i=>i.kind===k).length):undefined}));
 // "Take next approval": the first record waiting opens. One that is decided in the row (an adjustment, a disposal) stays here, cursor on its button.
 useOpenOnce(useOpenStep(),rows.state==="ok",()=>{const first=items[0];if(!first)return;
  if(!decisionPath(first.kind,first.id)){rememberStockRecord(first.href,first.no);window.location.assign(reviewHref(first));return;}
  setTimeout(()=>document.querySelector<HTMLElement>("[data-decide]")?.focus(),0);});
 /** One decision per click; a retry after a lost reply carries a new command and the server refuses a record already decided. */
 const approve=async(i:Item)=>{const path=decisionPath(i.kind,i.id);if(!path)return;setBusy(i.key);setNote(null);
  try{await call(path,{method:"POST",body:{accept:true,commandId:uuidV4()}});setNote({key:i.key,text:w.done,bad:false});load();}
  catch(e){setNote({key:i.key,text:officeRefusal(lang,e instanceof OperationsError?e.message:"operations_unavailable"),bad:true});}
  finally{setBusy(null);}};
 return <StockShell>
  <Head variant="stock" icon={SquareCheck} title={w.title} sub={ownListed?w.subAlone:w.sub} actions={<StockListPreview label={lang==="fr"?"Imprimer la liste":"Print list"} title={w.title} lang={lang} cols={w.cols.filter(c=>c!=="")}
   rows={shown.map(i=>({key:i.key,cells:[<span key="r"><b>{i.no}</b><small>{w.kinds[i.kind]}{i.urgent?" · Urgent":""}</small></span>,i.what,<span key="b">{name(i.byId)}<small>{i.at?when(i.at):""}</small></span>,i.value]}))}/>}/>
  {rows.state==="failed"?<StateMessage kind="unavailable" lang={lang} message={w.unread} onRetry={()=>load()}/>:
  <div className={cx(css.card,css.flush)}>
   <div className={css.bar}><SearchBox value={q} onChange={v=>{setQ(v);setPage(1);}} label={t.searchList}/><span className={css.count} aria-live="polite">{t.of(shown.length,items.length)}</span></div>
   <Chips label={t.status} items={chips} active={kind} onChange={k=>{setKind(k as Kind);setPage(1);}}/>
   {note&&<p className={note.bad?css.crit:css.line} role={note.bad?"alert":"status"}>{note.text}</p>}
   {rows.state==="ok"&&rows.stale&&<p className={css.line} role="status">{staleWords(lang==="fr")}</p>}
   {rows.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    shown.length===0?<Empty>{w.nothing}</Empty>:
    <Table caption={w.title} cols={w.cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(i=>({key:i.key,cells:[
     <span key="r"><Link className={css.link} href={i.href} onClick={()=>rememberStockRecord(i.href,i.no)}>{i.no}</Link><small className={css.sub}>{w.kinds[i.kind]}{i.urgent?" · "+(lang==="fr"?"Urgent":"Urgent"):""}</small></span>,
     i.what,
     <span key="b">{name(i.byId)}<small className={css.sub}>{i.at?when(i.at):""}</small></span>,
     i.value,
     decisionPath(i.kind,i.id)
      ?<span key="a" className={css.actions}><button type="button" className={cx("button-primary",css.rowBtn)} data-decide="" disabled={busy!==null} onClick={()=>void approve(i)}>{w.approve}</button>
        <Link className={cx("button-secondary",css.rowBtn)} href={i.href} onClick={()=>rememberStockRecord(i.href,i.no)}>{w.open}</Link></span>
      :<Link key="a" className={cx("button-primary",css.rowBtn)} href={reviewHref(i)} onClick={()=>rememberStockRecord(i.href,i.no)}>{w.review}</Link>]}))}/>}
   {pages>1&&<div className={css.pages}>{Array.from({length:pages},(_,i)=><button key={i} type="button" aria-current={at===i+1?"page":undefined} onClick={()=>setPage(i+1)}>{i+1}</button>)}</div>}
  </div>}
 </StockShell>;
}
