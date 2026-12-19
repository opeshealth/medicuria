"use client";
/**
 * The stock office Approval queue as drawn in 7-stock-office.html: "Everything waiting for your decision. Never your own records". Chips All,
 * Request, Purchase requisition, Adjustment, Stock count, Disposal; table Record, What, Asked by, Value, action. Only stock requests come
 * from the stock request service (submitted requests, scope=queue); adjustments waiting (GET M22/stores/adjustments?state=PENDING),
 * stock counts waiting for review (GET M22/stores/stock-counts) and disposals requested (GET M22/stores/office/disposals) are listed too
 * (round 3, 2026-12-19). The server refuses a decision on one's own record. Purchase requisitions keep the "not available yet" line.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {SquareCheck} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {failure,listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";
import {call} from "../../lib/facility-configuration/api";
import {LoadProblem,useDates,useStockText,type Loaded} from "../stock-requests/shared";
import {Chips,Empty,Head,SearchBox,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";
import {StockShell} from "../stock-office/StockShell";
import {OFFICE_BASE} from "./StockRequestQueue";

type Row=Record<string,unknown>;
type Item={key:string;kind:Kind;no:string;what:string;by:string;at:string;href:string;primary:boolean};
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
type Kind="ALL"|"REQUEST"|"REQUISITION"|"ADJUSTMENT"|"COUNT"|"DISPOSAL";
const KINDS:Kind[]=["ALL","REQUEST","REQUISITION","ADJUSTMENT","COUNT","DISPOSAL"];
const PER_PAGE=8;
const WORDS={
 en:{title:"Approval queue",sub:"Everything waiting for your decision. Never your own records",kinds:{ALL:"All",REQUEST:"Request",REQUISITION:"Purchase requisition",ADJUSTMENT:"Adjustment",COUNT:"Stock count",DISPOSAL:"Disposal"},
  cols:["Record","What","Asked by","Value",""],what:(dept:string,n:number)=>`${dept} · ${n} ${n===1?"line":"lines"}`,review:"Review",nothing:"Nothing waiting for you",
  missing:"Not available yet: approvals of purchase requisitions are not listed by this queue yet.",unread:"These records could not be read. This does not mean there are none.",
  adj:(dir:string,q:number)=>`${dir==="INCREASE"?"+":"−"}${q}`,count:(v:number)=>`variance ${v>0?"+":""}${v}`,open:"Open"},
 fr:{title:"File des approbations",sub:"Tout ce qui attend votre décision. Jamais vos propres dossiers",kinds:{ALL:"Tout",REQUEST:"Demande",REQUISITION:"Demande d’achat",ADJUSTMENT:"Ajustement",COUNT:"Inventaire",DISPOSAL:"Destruction"},
  cols:["Dossier","Objet","Demandé par","Valeur",""],what:(dept:string,n:number)=>`${dept} · ${n} ${n===1?"ligne":"lignes"}`,review:"Examiner",nothing:"Rien n’attend votre décision",
  missing:"Pas encore disponible : les approbations des demandes d’achat ne sont pas encore listées ici.",unread:"Ces dossiers n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.",
  adj:(dir:string,q:number)=>`${dir==="INCREASE"?"+":"−"}${q}`,count:(v:number)=>`écart ${v>0?"+":""}${v}`,open:"Ouvrir"},
};

export function StockApprovalQueue(){
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();
 const [rows,setRows]=useState<Loaded<StockRequestSummary[]>>({state:"loading"});
 const [kind,setKind]=useState<Kind>("ALL"),[q,setQ]=useState(""),[page,setPage]=useState(1);
 const [other,setOther]=useState<Record<"ADJUSTMENT"|"COUNT"|"DISPOSAL",Row[]|null>>({ADJUSTMENT:null,COUNT:null,DISPOSAL:null});
 const load=useCallback(()=>{
  setRows(r=>r.state==="ok"?r:{state:"loading"});
  listRequests({scope:"queue",status:"SUBMITTED"}).then(value=>setRows({state:"ok",value:value.filter(r=>r.status==="SUBMITTED")}),e=>setRows({state:"failed",f:failure(e)}));
  const read=(path:string,keep:(r:Row)=>boolean)=>call<Row[]>(path).then(v=>Array.isArray(v)?v.filter(keep):[],()=>null);
  void Promise.all([read("M22/stores/adjustments?state=PENDING&limit=50",r=>r.state==="PENDING"),
   read("M22/stores/stock-counts?limit=50",r=>r.state==="PENDING"),
   read("M22/stores/office/disposals?limit=100",r=>r.status==="REQUESTED")]).then(([a,c,d])=>setOther({ADJUSTMENT:a,COUNT:c,DISPOSAL:d}));
 },[]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const all=rows.state==="ok"?rows.value:[];
 const items=useMemo<Item[]>(()=>[
  ...all.map(r=>({key:"R"+r.requestNo,kind:"REQUEST" as Kind,no:r.requestNo,what:w.what(r.unitCode,r.lineCount),by:r.requestedByName??t.unknownPerson,at:r.submittedAt??r.createdAt,href:OFFICE_BASE+"/"+r.requestNo,primary:true})),
  ...(other.ADJUSTMENT??[]).map(r=>({key:"A"+s(r.adjustmentId),kind:"ADJUSTMENT" as Kind,no:"ADJ-"+s(r.adjustmentId).slice(0,8).toUpperCase(),what:`${s(r.lot)} · ${s(r.bin)} · ${w.adj(s(r.direction),Number(r.quantity)||0)} · ${s(r.reasonCode)}`,by:s(r.requestedBy).slice(0,8),at:s(r.requestedAt),href:"/workforce/stores/adjustments",primary:false})),
  ...(other.COUNT??[]).map(r=>({key:"C"+s(r.countId),kind:"COUNT" as Kind,no:"SC-"+s(r.countId).slice(0,8).toUpperCase(),what:`${s(r.title)} · ${s(r.lot)} · ${w.count(Number(r.variance)||0)}`,by:"—",at:s(r.requestedAt),href:"/workforce/stores/stock-counts/"+s(r.countId),primary:false})),
  ...(other.DISPOSAL??[]).map(r=>({key:"D"+s(r.disposalId),kind:"DISPOSAL" as Kind,no:"DSP-"+s(r.disposalId).slice(0,8).toUpperCase(),what:`${s(r.title)} · ${s(r.lot)} · ${s(r.quantity)} · ${s(r.reason)}`,by:"—",at:s(r.createdAt),href:"/workforce/stores/disposal",primary:false})),
 ],[all,other,w,t]);
 const shown=useMemo(()=>{const n=q.trim().toLowerCase();return kind==="REQUISITION"?[]:items.filter(i=>(kind==="ALL"||i.kind===kind)&&(!n||[i.no,i.what,i.by].join(" ").toLowerCase().includes(n)));},[items,kind,q]);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(page,pages);
 const known=(k:Kind)=>k==="ALL"?rows.state==="ok":k==="REQUEST"?rows.state==="ok":k==="REQUISITION"?false:other[k]!==null;
 const chips=KINDS.map(k=>({key:k,label:w.kinds[k],count:known(k)?(k==="ALL"?items.length:items.filter(i=>i.kind===k).length):undefined}));
 return <StockShell>
  <Head variant="stock" icon={SquareCheck} title={w.title} sub={w.sub}/>
  {rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:
  <div className={cx(css.card,css.flush)}>
   <div className={css.bar}><SearchBox value={q} onChange={v=>{setQ(v);setPage(1);}} label={t.searchList}/><span className={css.count} aria-live="polite">{t.of(shown.length,all.length)}</span></div>
   <Chips label={t.status} items={chips} active={kind} onChange={k=>{setKind(k as Kind);setPage(1);}}/>
   {rows.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    kind==="REQUISITION"?<Empty>{w.missing}</Empty>:kind!=="ALL"&&!known(kind)?<Empty>{w.unread}</Empty>:
    shown.length===0?<Empty>{w.nothing}</Empty>:
    <Table caption={w.title} cols={w.cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(i=>({key:i.key,cells:[
     <span key="r"><Link className={css.link} href={i.href}>{i.no}</Link><small className={css.sub}>{w.kinds[i.kind]}</small></span>,
     i.what,
     <span key="b">{i.by}<small className={css.sub}>{i.at?when(i.at):""}</small></span>,
     "—",
     <Link key="a" className={cx(i.primary?"button-primary":"button-secondary",css.rowBtn)} href={i.href}>{i.primary?w.review:w.open}</Link>]}))}/>}
   {kind==="ALL"&&rows.state==="ok"&&<Empty>{w.missing}</Empty>}
   {pages>1&&<div className={css.pages}>{Array.from({length:pages},(_,i)=><button key={i} type="button" aria-current={at===i+1?"page":undefined} onClick={()=>setPage(i+1)}>{i+1}</button>)}</div>}
  </div>}
 </StockShell>;
}
