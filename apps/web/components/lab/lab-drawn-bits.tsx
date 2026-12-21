"use client";
/**
 * Shared drawn-page pieces for the laboratory pages of the owner's drawing (6-laboratory.html) that live outside
 * LabDrawnPages.tsx: quality control, equipment, reagents and inventory, reports, team and tasks, laboratory
 * settings and the stock-requests bridge. Drawn rows, white tables, the quiet empty line and the stores (M22)
 * read through the operations proxy — the same proxy the stock office screens use; the laboratory modules read
 * only what that proxy allows and say so when they cannot. Nothing clinical is written here.
 */
import {useCallback,useEffect,useState,type CSSProperties,type ReactNode} from "react";
import {s,rows,type Row} from "./lab-kit";
import {call} from "../../lib/facility-configuration/api";
import {pages as css} from "./lab-classes";

export const cols=(c:string)=>({"--cols":c} as CSSProperties);
/** A drawn line: one white row with the drawn column widths. */
export function DrawnRow({c,children}:{c:string;children:ReactNode[]}){
 return <div className={css.row} style={cols(c)}>{children.map((x,i)=><div key={i}>{x}</div>)}</div>;
}
/** A drawn table in its white box. */
export function DrawnTable({label,head,children}:{label:string;head:ReactNode[];children:ReactNode}){
 return <div className={css.box} tabIndex={0} role="region" aria-label={label}><table className={css.table} aria-label={label}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function EmptyLine({children}:{children:ReactNode}){return <p className={css.empty} role="status">{children}</p>;}
export function Tiles({values}:{values:[string,string][]}){
 return <div className={css.tiles}>{values.map(([v,l])=><div key={l} className={css.tile}><b>{v}</b><span>{l}</span></div>)}</div>;
}
/** Whole numbers as the drawing shows them; a value that is not a finite number stays a dash, never a guess. */
export const num=(v:unknown):string=>{const n=typeof v==="number"?v:Number(s(v));return Number.isFinite(n)?String(Math.round(n)):"—";};
/** Minutes as the drawing shows them ("1 h 48", "45 min"); missing stays a dash. */
export function minutes(v:unknown,lang:string):string{
 const n=typeof v==="number"?v:Number(s(v));if(!Number.isFinite(n))return "—";
 const total=Math.max(0,Math.round(n)),h=Math.floor(total/60),m=total%60;
 return h?(lang==="fr"?`${h} h ${String(m).padStart(2,"0")}`:`${h} h ${m}`):`${m} ${lang==="fr"?"min":"min"}`;
}
export const isToday=(v:unknown,now=new Date()):boolean=>{
 const d=new Date(s(v));return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===now.toISOString().slice(0,10);
};
export const sameWeekFrom=(v:unknown,now=new Date()):boolean=>{
 const d=new Date(s(v));if(!Number.isFinite(d.getTime()))return false;
 const day=(x:Date)=>{const t=new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth(),x.getUTCDate()));t.setUTCDate(t.getUTCDate()-((t.getUTCDay()+6)%7));return t.getTime();};
 return day(d)===day(now);
};
/** Local value for a datetime-local input, and back to an ISO instant (the same pair the drawn panels use). */
export const nowLocal=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);};
export const fromLocal=(v:string)=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():"";};
export const CODE_OK=/^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$/;
export const NUMERIC=/^-?\d{1,18}(\.\d{1,12})?$/;

/** One stores lot as the drawn Reagents page shows it, from the M22 expiry/reorder reports. */
export type StockLot={itemId:string;sku:string;title:string;lot:string;bin:string;onHand:number;reserved:number;held:number;
 expiryDate:string;daysToExpiry:number|null;statusWord:string;low:boolean;unit:string|null};
/** Items the hospital marked for the laboratory in the stores (code or name), as the page says in words. */
const LAB_MARKER=/\bLAB\b|REAGEN|ANALYS|TEST[\s-]?KIT|STRIP|TUBE|CULTURE|GLUCOSE|HAEMO|HEMO/i;
/** labItems: the stores items the hospital's own words mark as laboratory items, with or without a lot. */
export type StoresRead={items:Row[]|null;labItems:Row[]|null;lots:StockLot[]|null;failed:boolean};
/**
 * The laboratory-marked stores lots: the expiry report (every lot with its quantity and expiry) joined to the
 * reorder report (what is low) and the item list (what the item is called and its unit), all through the
 * operations proxy the stock office uses. A failed read is reported as failed, never as an empty shelf.
 */
export function useLabStock():StoresRead&{reload:()=>void}{
 const [state,setState]=useState<StoresRead>({items:null,labItems:null,lots:null,failed:false});
 const load=useCallback(async()=>{
  try{
   // The hospital's own words for a laboratory item (setting m11.reagent_store_categories); the built-in list only when it cannot be read.
   const chosen=await fetch("/api/lab/proxy/lab-settings",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin"}).then(r=>r.ok?r.json() as Promise<{reagentStoreCategories?:unknown}>:null).catch(()=>null);
   const marks=Array.isArray(chosen?.reagentStoreCategories)?(chosen.reagentStoreCategories as unknown[]).map(x=>s(x).toUpperCase()).filter(Boolean):[];
   const ours=(text:string)=>marks.length?marks.some(m=>m==="LAB"?/\bLAB\b/i.test(text):text.toUpperCase().includes(m)):LAB_MARKER.test(text);
   const [itemRows,expiry,reorder]=await Promise.all([
    call<Row[]>("M22/items?limit=100"),
    call<Row[]>("M22/stores/reports/expiry?limit=100"),
    call<Row[]>("M22/stores/reports/reorder?limit=100").catch(()=>[] as Row[]),
   ]);
   const items=rows(itemRows).filter(r=>r.recordType==="STOCK_ITEM");
   const byId=new Map(items.map(r=>[s(r.id),r]));
   const lowIds=new Set(rows(reorder).filter(r=>Number(r.usableAvailable)<=Number(r.reorderPoint)).map(r=>s(r.itemId)));
   const lots:StockLot[]=rows(expiry).map(r=>{
    const item=byId.get(s(r.itemId)),f=(item?.fields??{}) as Row;
    const days=r.daysToExpiry==null?null:Number(r.daysToExpiry);
    const statusWord=days!==null&&days<0?"EXPIRED":s(r.status)!==""?s(r.status):days!==null&&days<=30?"EXPIRING":"OK";
    return {itemId:s(r.itemId),sku:s(r.sku)||s(f.sku),title:s(r.title)||s(f.title),lot:s(r.lot),bin:s(r.bin),
     onHand:Number(r.onHand??0),reserved:Number(r.reserved??0),held:Number(r.held??0),expiryDate:s(r.expiryDate),
     daysToExpiry:days,statusWord,low:lowIds.has(s(r.itemId)),unit:typeof f.unit==="string"?f.unit:null};
   }).filter(l=>ours(l.sku+" "+l.title));
   const labItems=items.filter(r=>{const x=(r.fields??{}) as Row;return ours(s(x.sku)+" "+s(x.title));});
   setState({items,labItems,lots,failed:false});
  }catch{setState(prev=>({items:prev.items,labItems:prev.labItems,lots:prev.lots,failed:true}));}
 },[]);
 useEffect(()=>{void load();},[load]);
 return {...state,reload:()=>void load()};
}
