"use client";
/**
 * Four drawn stock office pages that already have a read in the stores service (operations M22, existing proxy routes):
 * Reorder (reports/reorder, items at or below their reorder point), Batches and expiry (reports/expiry, expired and expiring lots within the
 * hospital's warning setting), Adjustments (adjustments) and Stock counts (stock-counts, counts still waiting for someone). Each keeps the drawn
 * head, chips, filters, columns and empty line; a chip or column the service does not give stays with no count or "—". Nothing is computed
 * here except counting the rows that were read. Each row opens its drawn record page, where adjustments and counts are decided through the stores service.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import {StateMessage} from "../dashboards/kit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime} from "../../lib/facility-profile";
import {Chips,Empty,Head,Kpis,SearchBox,Table,cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {StockFormHost} from "./StockForms";
import {StockHeadActions,exampleRow} from "./StockHeadActions";
import {recordHref} from "./StockRecords";
import {STOCK_SPEC} from "./stock-office-text";
import {STOCK_ICON} from "./StockOfficePages";

export type LivePage="reorder"|"batches-and-expiry"|"adjustments"|"stock-counts";
type Row=Record<string,unknown>;
const ROUTE:Record<LivePage,string>={reorder:"M22/stores/reports/reorder?limit=100","batches-and-expiry":"M22/stores/reports/expiry?limit=100",
 adjustments:"M22/stores/adjustments?limit=50","stock-counts":"M22/stores/stock-counts?limit=50"};
const PER_PAGE=8;
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const num=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v))?Number(v):null;
type Read={state:"loading"}|{state:"ok";rows:Row[]}|{state:"failed";status:number;code:string};

async function read(route:string):Promise<Read>{
 try{
  const res=await fetch("/api/operations/proxy/"+route,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(!res.ok||!Array.isArray(body))return {state:"failed",status:res.status,code:body&&typeof body==="object"&&"error" in body?String((body as {error:unknown}).error):"operations_unavailable"};
  return {state:"ok",rows:body as Row[]};
 }catch{return {state:"failed",status:0,code:"operations_unavailable"};}
}

const W={
 en:{status:{EXPIRED:"Expired",EXPIRING:"Expiring",PENDING:"Waiting",APPROVED:"Approved",REJECTED:"Rejected",COUNT_WAITING:"Waiting approval",BELOW:"At or below reorder"},
  dir:{INCREASE:"+",DECREASE:"−"},open:"Open",notBuilt:"Not built yet: no service records this step.",noRead:"This list could not be read. This does not mean it is empty.",
  denied:"Your job does not include this list.",off:"Stores is not switched on for this hospital.",login:"Sign in again to continue.",
  partial:"Not connected yet: the stores service does not give this view.",days:(n:number)=>n<0?`${-n} days ago`:`in ${n} days`,today:"Today this work is done on: ",
  search:"Search this list",reasons:{DAMAGED:"Damaged",EXPIRED_WRITE_OFF:"Expired write-off",LOST:"Lost",FOUND:"Found",DATA_CORRECTION:"Data correction",COUNT_VARIANCE:"Count variance"} as Record<string,string>},
 fr:{status:{EXPIRED:"Périmé",EXPIRING:"Bientôt périmé",PENDING:"En attente",APPROVED:"Approuvé",REJECTED:"Refusé",COUNT_WAITING:"En attente d’approbation",BELOW:"Au seuil de commande ou en dessous"},
  dir:{INCREASE:"+",DECREASE:"−"},open:"Ouvrir",notBuilt:"Pas encore construit : aucun service n’enregistre cette étape.",noRead:"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.",
  denied:"Votre fonction ne donne pas accès à cette liste.",off:"Le magasin n’est pas activé pour cet hôpital.",login:"Reconnectez-vous pour continuer.",
  partial:"Pas encore relié : le service du magasin ne donne pas cette vue.",days:(n:number)=>n<0?`il y a ${-n} jours`:`dans ${n} jours`,today:"Aujourd’hui, ce travail se fait sur : ",
  search:"Rechercher dans cette liste",reasons:{DAMAGED:"Abîmé",EXPIRED_WRITE_OFF:"Mise au rebut pour péremption",LOST:"Perdu",FOUND:"Retrouvé",DATA_CORRECTION:"Correction de saisie",COUNT_VARIANCE:"Écart d’inventaire"} as Record<string,string>},
};
type Words=(typeof W)["en"];

/** Which drawn chip a row belongs to (the first chip, All, holds every row read). Chips not listed here have no server view. */
function chipOf(page:LivePage,r:Row):number[]{
 switch(page){
  case "reorder":return [];
  case "batches-and-expiry":return [str(r.status)==="EXPIRED"?1:2];
  case "adjustments":return [str(r.state)==="PENDING"?1:str(r.state)==="APPROVED"?3:str(r.state)==="REJECTED"?4:-1];
  case "stock-counts":return [2];
 }
}
/** Drawn chips that the read covers (others show no count and the "not available" line). */
const KNOWN:Record<LivePage,number[]>={reorder:[0],"batches-and-expiry":[1,2],adjustments:[0,1,3,4],"stock-counts":[0,2]};

const liveHref=(page:LivePage,r:Row)=>page==="adjustments"?recordHref("adjustment",str(r.adjustmentId)):page==="stock-counts"?recordHref("stock-count",str(r.countId))
 :page==="batches-and-expiry"?recordHref("batch",str(r.lot)):recordHref("item",str(r.itemId));
function cells(page:LivePage,r:Row,w:Words,href:string):ReactNode[]{
 const open=<Link key="o" className={cx("button-secondary",css.rowBtn)} href={href}>{w.open}</Link>;
 const item=<span key="i"><b>{str(r.title)||"—"}</b>{str(r.sku)&&<small className={css.sub}>{str(r.sku)}</small>}</span>;
 switch(page){
  case "reorder":return [item,num(r.usableAvailable)??"—",num(r.reorderPoint)??"—","—","—",open];
  case "batches-and-expiry":{const d=num(r.daysToExpiry);const st=str(r.status);
   return [item,<span key="b">{str(r.lot)}<small className={css.sub}>{str(r.bin)}</small></span>,<span key="e">{str(r.expiryDate)||"—"}{d!==null&&<small className={css.sub}>{w.days(d)}</small>}</span>,
    num(r.onHand)??"—",<span key="s" className={cx(css.opill,st==="EXPIRED"?css.urg:css.warn)}>{w.status[st as "EXPIRED"]??st}</span>,open];}
  case "adjustments":{const st=str(r.state);const reason=str(r.reasonCode);
   return [<span key="a"><b>{str(r.adjustmentId).slice(0,8).toUpperCase()}</b>{str(r.requestedAt)&&<small className={css.sub}>{showTime(str(r.requestedAt))}</small>}</span>,
    <span key="i">{str(r.lot)}<small className={css.sub}>{str(r.bin)}</small></span>,(w.dir[str(r.direction) as "INCREASE"]??"")+(num(r.quantity)??"—"),
    w.reasons[reason]??reason,<span key="s" className={cx(css.opill,st==="APPROVED"?css.ok:st==="REJECTED"?css.urg:css.warn)}>{w.status[st as "PENDING"]??st}</span>,open];}
  case "stock-counts":return [<span key="c"><b>{str(r.countId).slice(0,8).toUpperCase()}</b>{str(r.requestedAt)&&<small className={css.sub}>{showTime(str(r.requestedAt))}</small>}</span>,
   <span key="w">{str(r.title)||"—"}<small className={css.sub}>{str(r.lot)}</small></span>,str(r.bin)||"—",1,<span key="s" className={cx(css.opill,css.warn)}>{w.status.COUNT_WAITING}</span>,open];
 }
}

export function StockLivePage({page}:{page:LivePage}){const [raw]=useShellLanguage();const lang:Lang=raw==="fr"?"fr":"en";return <StockFormHost lang={lang}><StockLiveBody page={page}/></StockFormHost>;}
function StockLiveBody({page}:{page:LivePage}){
 const [raw]=useShellLanguage();const lang:Lang=raw==="fr"?"fr":"en";const [flt,setFlt]=useState<Record<string,string>>({});const w=W[lang];
 const spec=STOCK_SPEC[page][lang];
 const [data,setData]=useState<Read>({state:"loading"});
 const [chip,setChip]=useState(0),[q,setQ]=useState(""),[pg,setPg]=useState(1);
 const load=useCallback(()=>{void read(ROUTE[page]).then(setData);},[page]);
 useEffect(load,[load]);
 useEffect(()=>{const id=setInterval(()=>{if(document.visibilityState==="visible")load();},30000);return ()=>clearInterval(id);},[load]);
 const rows=useMemo(()=>data.state==="ok"?(page==="reorder"?data.rows.filter(r=>r.belowReorderPoint===true):data.rows):[],[data,page]);
 const chips=(spec.chips??[]).map((label,i)=>({key:String(i),label,count:data.state==="ok"&&KNOWN[page].includes(i)?(i===0?rows.length:rows.filter(r=>chipOf(page,r).includes(i)).length):undefined}));
 const known=chip===0||KNOWN[page].includes(chip);
 const n=q.trim().toLowerCase();
 const shown=known?rows.filter(r=>(chip===0||chipOf(page,r).includes(chip))&&(!n||[r.title,r.sku,r.lot,r.bin,r.reasonCode].map(str).join(" ").toLowerCase().includes(n))):[];
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const cols=spec.lists?.[0]?.cols??[];
 const kpis=page==="batches-and-expiry"&&spec.kpis?spec.kpis.map((label,i)=>({key:label,icon:STOCK_ICON[page],label,
  value:data.state==="ok"&&i===0?rows.filter(r=>str(r.status)==="EXPIRED").length:data.state==="ok"&&i===1?rows.filter(r=>str(r.status)==="EXPIRING").length:"—"})):null;
 const failed=data.state==="failed"?data:null;
 return <div className={css.page}>
  <Head variant="stock" icon={STOCK_ICON[page]} title={spec.title} sub={spec.sub} actions={<StockHeadActions page={page} lang={lang}/>}/>
  {kpis&&<Kpis label={spec.title} items={kpis}/>}
  <section className={cx(css.card,css.flush)} aria-label={spec.title}>
   <div className={css.bar}>
    <SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={w.search}/>
    {spec.filters?.map(f=><label key={f} className={css.filter}>{f}{/^(From|To|Du|Au)$/.test(f)?<input className={css.select} type="date" value={flt[f]??""} onChange={e=>setFlt({...flt,[f]:e.target.value})}/>:<select className={css.select} value={flt[f]??""} onChange={e=>setFlt({...flt,[f]:e.target.value})}><option value="">{lang==="fr"?"Tout":"All"}</option></select>}</label>)}
    {data.state==="ok"&&<span className={css.count} aria-live="polite">{lang==="fr"?`${shown.length} sur ${rows.length}`:`${shown.length} of ${rows.length}`}</span>}
   </div>
   {chips.length>0&&<Chips label={spec.title} items={chips} active={String(chip)} onChange={k=>{setChip(+k);setPg(1);}}/>}
   {data.state==="loading"?<StateMessage kind="loading" lang={lang} message={lang==="fr"?"Chargement…":"Loading…"}/>
    :failed?<StateMessage kind={failed.status===401?"login":failed.status===403?"denied":"unavailable"} lang={lang}
      message={failed.status===401?w.login:failed.code==="module_not_authorized"?w.off:failed.status===403?w.denied:w.noRead} onRetry={failed.status===401||failed.status===403?undefined:load}/>
    :!known?<><Table caption={spec.title} cols={cols} rows={[]}/><Empty>{w.partial}</Empty></>
    :shown.length===0?<><Table caption={spec.title} cols={cols} rows={exampleRow(page,cols,lang)}/><Empty>{spec.empty??(lang==="fr"?"Rien ne correspond.":"Nothing matches.")}</Empty></>
    :<Table caption={spec.title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map((r,i)=>({key:str(r.adjustmentId)||str(r.countId)||(str(r.itemId)+str(r.lot)+str(r.bin))||String(i),cells:cells(page,r,w,liveHref(page,r))}))}/>}
   {pages>1&&<div className={css.pages}>{Array.from({length:pages},(_,i)=><button key={i} type="button" aria-current={at===i+1?"page":undefined} onClick={()=>setPg(i+1)}>{i+1}</button>)}</div>}
  </section>
  {(spec.lists?.length??0)>1&&spec.lists!.slice(1).map((l,i)=><section key={i} className={cx(css.card,css.flush)} aria-label={l.title??spec.title}>
   {l.title&&<div className={css.bar}><h2 className={css.cardTitle}>{l.title}</h2></div>}
   <Table caption={l.title??spec.title} cols={l.cols} rows={[]}/><Empty>{w.partial}</Empty></section>)}
 </div>;
}
