"use client";
/** One card with one list of a purchase record: it says when it waits, when it was refused, when it could not be read and when it is empty. */
import Link from "next/link";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {OperationsError} from "../../lib/facility-configuration/api";
import {Card,Empty,Line,Table,cx,drawnCss as css,pillClass,type Lang} from "../drawn-work/DrawnWork";
import {ask,unreadWords,type Asked} from "./stock-lists";
import {StockPager} from "./StockOfficeShared";
import {paidState,paidTone,paidWord} from "./purchase-words";

export type Row=Record<string,unknown>;
export const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
export const rowsOf=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];
/** Reads once and again on `load`; undefined while on its way. "Nothing recorded" of the service is an empty answer, not a failure. */
export function useAsked<T>(read:()=>Promise<T>,deps:unknown[],empty?:T):[Asked<T>|undefined,()=>void]{
 const [got,setGot]=useState<Asked<T>|undefined>(undefined),[tick,setTick]=useState(0);
 useEffect(()=>{let live=true;
  void ask(read().catch(e=>{if(empty!==undefined&&e instanceof OperationsError&&(e.status===404||e.message==="not_found"))return empty;throw e;})).then(a=>{if(live)setGot(a);});
  return ()=>{live=false;};},[...deps,tick]); // eslint-disable-line react-hooks/exhaustive-deps
 return [got,useCallback(()=>setTick(t=>t+1),[])];
}
/** The most rows one call of the buying and stores services gives. */
const FULL=200;
/** Said when a read came back full: rows may be missing, so what is shown is never taken for everything. */
export const cutNote=(a:Asked<Row[]>|undefined,lang:Lang)=>(a?.value?.length??0)<FULL?undefined:lang==="fr"?"Seuls les 200 premiers enregistrements ont été lus : il peut en manquer ici.":"Only the first 200 records were read: some may be missing here.";
/** The rows of a read that a card is about; a read that failed or is on its way stays as it is. */
export const part=<T,>(a:Asked<T>|undefined,pick:(v:T)=>Row[]):Asked<Row[]>|undefined=>!a?undefined:a.why?{value:null,why:a.why}:{value:pick(a.value as T)};
/** The name of a record, leading to its page. */
export const To=({href,children}:{href:string;children:ReactNode})=><Link className={css.link} href={href}>{children}</Link>;
export function PaidPill({row,lang}:{row:Row;lang:Lang}){const s=paidState(row);return s.key?<span className={pillClass(paidTone(s))}>{paidWord(s,lang==="fr")}</span>:<>—</>;}
const PER=10;
export function PurchaseList({title,id,lang,got,cols,cells,none,numeric,actions,note}:{title:string;id:string;lang:Lang;got:Asked<Row[]>|undefined;cols:string[];cells:(r:Row)=>ReactNode[];none:string;numeric?:number[];actions?:ReactNode;note?:string}){
 const [pg,setPg]=useState(1);const rows=got?.value??[],pages=Math.max(1,Math.ceil(rows.length/PER)),at=Math.min(pg,pages);
 return <Card title={title} id={id} actions={actions}>
  {!got||got.why?<Line>{unreadWords(got?.why??null,lang==="fr")}</Line>:rows.length===0?<Empty>{none}</Empty>
   :<><Table caption={title} cols={cols} numeric={numeric} rows={rows.slice((at-1)*PER,at*PER).map((r,i)=>({key:id+(at-1)*PER+i,cells:cells(r)}))}/><StockPager page={at} pages={pages} onPage={setPg} lang={lang}/></>}
  {note&&got&&!got.why&&<Line>{note}</Line>}
 </Card>;
}
/** Facts of a record. An empty value is said as "—", so a missing detail is seen and can be filled in. */
export const Facts=({rows}:{rows:[string,ReactNode][]})=><dl className={cx(css.kv)}>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v===""||v===null||v===undefined?"—":v}</dd></div>)}</dl>;
