"use client";
/**
 * The stock office Approval queue as drawn in 7-stock-office.html: "Everything waiting for your decision. Never your own records". Chips All,
 * Request, Purchase requisition, Adjustment, Stock count, Disposal; table Record, What, Asked by, Value, action. Only stock requests come
 * from a service today (submitted requests, scope=queue); the server refuses a decision on one's own request. Purchase requisitions,
 * adjustments, counts and disposals keep their drawn chips with the "not available yet" line until their approval lists exist.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {SquareCheck} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {failure,listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";
import {LoadProblem,useDates,useStockText,type Loaded} from "../stock-requests/shared";
import {Chips,Empty,Head,SearchBox,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";
import {StockShell} from "../stock-office/StockShell";
import {OFFICE_BASE} from "./StockRequestQueue";

type Kind="ALL"|"REQUEST"|"REQUISITION"|"ADJUSTMENT"|"COUNT"|"DISPOSAL";
const KINDS:Kind[]=["ALL","REQUEST","REQUISITION","ADJUSTMENT","COUNT","DISPOSAL"];
const PER_PAGE=8;
const WORDS={
 en:{title:"Approval queue",sub:"Everything waiting for your decision. Never your own records",kinds:{ALL:"All",REQUEST:"Request",REQUISITION:"Purchase requisition",ADJUSTMENT:"Adjustment",COUNT:"Stock count",DISPOSAL:"Disposal"},
  cols:["Record","What","Asked by","Value",""],what:(dept:string,n:number)=>`${dept} · ${n} ${n===1?"line":"lines"}`,review:"Review",nothing:"Nothing waiting for you",
  missing:"Not available yet: approvals of purchase requisitions, adjustments, stock counts and disposals are not listed by any service yet."},
 fr:{title:"File des approbations",sub:"Tout ce qui attend votre décision. Jamais vos propres dossiers",kinds:{ALL:"Tout",REQUEST:"Demande",REQUISITION:"Demande d’achat",ADJUSTMENT:"Ajustement",COUNT:"Inventaire",DISPOSAL:"Destruction"},
  cols:["Dossier","Objet","Demandé par","Valeur",""],what:(dept:string,n:number)=>`${dept} · ${n} ${n===1?"ligne":"lignes"}`,review:"Examiner",nothing:"Rien n’attend votre décision",
  missing:"Pas encore disponible : aucun service ne liste encore les approbations des demandes d’achat, ajustements, inventaires et destructions."},
};

export function StockApprovalQueue(){
 const {lang,t}=useStockText();const w=WORDS[lang];const {when}=useDates();
 const [rows,setRows]=useState<Loaded<StockRequestSummary[]>>({state:"loading"});
 const [kind,setKind]=useState<Kind>("ALL"),[q,setQ]=useState(""),[page,setPage]=useState(1);
 const load=useCallback(()=>{
  setRows(r=>r.state==="ok"?r:{state:"loading"});
  listRequests({scope:"queue",status:"SUBMITTED"}).then(value=>setRows({state:"ok",value:value.filter(r=>r.status==="SUBMITTED")}),e=>setRows({state:"failed",f:failure(e)}));
 },[]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const all=rows.state==="ok"?rows.value:[];
 const shown=useMemo(()=>{const n=q.trim().toLowerCase();return kind==="ALL"||kind==="REQUEST"?all.filter(r=>!n||[r.requestNo,r.unitCode,r.requestedByName??""].join(" ").toLowerCase().includes(n)):[];},[all,kind,q]);
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(page,pages);
 const chips=KINDS.map(k=>({key:k,label:w.kinds[k],count:rows.state==="ok"&&(k==="REQUEST")?all.length:undefined}));
 return <StockShell>
  <Head variant="stock" icon={SquareCheck} title={w.title} sub={w.sub}/>
  {rows.state==="failed"?<LoadProblem f={rows.f} lang={lang} t={t} onRetry={load}/>:
  <div className={cx(css.card,css.flush)}>
   <div className={css.bar}><SearchBox value={q} onChange={v=>{setQ(v);setPage(1);}} label={t.searchList}/><span className={css.count} aria-live="polite">{t.of(shown.length,all.length)}</span></div>
   <Chips label={t.status} items={chips} active={kind} onChange={k=>{setKind(k as Kind);setPage(1);}}/>
   {rows.state==="loading"?<StateMessage kind="loading" lang={lang} message={t.loading}/>:
    kind!=="ALL"&&kind!=="REQUEST"?<Empty>{w.missing}</Empty>:
    shown.length===0?<Empty>{w.nothing}</Empty>:
    <Table caption={w.title} cols={w.cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(r=>({key:r.requestNo,cells:[
     <span key="r"><Link className={css.link} href={OFFICE_BASE+"/"+r.requestNo}>{r.requestNo}</Link><small className={css.sub}>{w.kinds.REQUEST}</small></span>,
     w.what(r.unitCode,r.lineCount),
     <span key="b">{r.requestedByName??t.unknownPerson}<small className={css.sub}>{when(r.submittedAt??r.createdAt)}</small></span>,
     "—",
     <Link key="a" className={cx("button-primary",css.rowBtn)} href={OFFICE_BASE+"/"+r.requestNo}>{w.review}</Link>]}))}/>}
   {kind==="ALL"&&rows.state==="ok"&&<Empty>{w.missing}</Empty>}
   {pages>1&&<div className={css.pages}>{Array.from({length:pages},(_,i)=><button key={i} type="button" aria-current={at===i+1?"page":undefined} onClick={()=>setPage(i+1)}>{i+1}</button>)}</div>}
  </div>}
 </StockShell>;
}
