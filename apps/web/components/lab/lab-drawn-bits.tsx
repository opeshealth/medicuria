"use client";
/**
 * Shared drawn-page pieces for the laboratory pages of the owner's drawing (6-laboratory.html) that live outside
 * LabDrawnPages.tsx: quality control, equipment, reagents and inventory, reports, team and tasks, laboratory
 * settings and the stock-requests bridge. Drawn rows, white tables, the quiet empty line and the stores (M22)
 * read through the operations proxy — the same proxy the stock office screens use; the laboratory modules read
 * only what that proxy allows and say so when they cannot. Nothing clinical is written here.
 */
import {useCallback,useEffect,useState,type CSSProperties,type ReactNode} from "react";
import {Clock3,Inbox,Lock,RotateCw,TriangleAlert} from "lucide-react";
import {facilityClockIn,facilityDay} from "../../lib/facility-format";
import {facilityInstant,facilityZone} from "../../lib/facility-profile";
import {s,useLab,type Row} from "./lab-kit";
import {OperationsError,call} from "../../lib/facility-configuration/api";
import {ALL_DATED_LOTS_DAYS,STORES_READ_LIMIT,labMarker,labShelf,readEveryPage,stockProblem,type StockLot,type StockProblem} from "./lab-stock";
import {pages as css} from "./lab-classes";

export const cols=(c:string)=>({"--cols":c.replace(/(^| )1fr(?= |$)/g,"$1minmax(160px,1fr)")} as CSSProperties);// a free column is never squeezed to nothing
/** A drawn line: one white row with the drawn column widths. */
export function DrawnRow({c,children}:{c:string;children:ReactNode[]}){
 return <div className={css.row} style={cols(c)}>{children.map((x,i)=><div key={i}>{x}</div>)}</div>;
}
/** A drawn table in its white box. `note`: what stands under the head while there is no row (an EmptyLine or ReadLine with `inside`). */
export function DrawnTable({label,head,children,note}:{label:string;head:ReactNode[];children?:ReactNode;note?:ReactNode}){
 return <div className={css.box} tabIndex={0} role="region" aria-label={label}><table className={"list-look "+css.table} aria-label={label}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{children}</tbody></table>{note}</div>;
}
const LINE_ICON={empty:Inbox,loading:Clock3,failed:TriangleAlert,denied:Lock};
/** A list with nothing to show: its own white card with an icon and the words; `inside` a drawn table or card it has no border of its own.
 *  An empty list, a list being read, a failed read and a refused read each have their own icon and words, so none is taken for another. */
export function EmptyLine({children,kind="empty",inside,onRetry}:{children:ReactNode;kind?:keyof typeof LINE_ICON;inside?:boolean;onRetry?:()=>void}){
 const {t}=useLab(),Icon=LINE_ICON[kind];
 return <div className={inside?css.line:css.line+" "+css.lineCard} data-line={kind} role={kind==="failed"||kind==="denied"?"alert":"status"}><Icon aria-hidden="true"/><div>{children}</div>
  {onRetry&&<button type="button" className={css.chip} onClick={onRetry}><RotateCw aria-hidden="true"/>{t.retry}</button>}</div>;
}
/** A list that is not on screen yet: being read, or failed with a way to try again. */
export function ReadLine({failed,reload,inside,words}:{failed:boolean;reload:()=>void;inside?:boolean;words?:string}){
 const {t}=useLab();
 return failed?<EmptyLine kind="failed" inside={inside} onRetry={reload}>{words??t.listFailedTitle+". "+t.listFailed}</EmptyLine>:<EmptyLine kind="loading" inside={inside}>{t.loading}</EmptyLine>;
}
/** The rows on screen could not be read again: they stay, and this says they may be old. */
/** Older finished orders the service did not send: said under the list, never a silent cut. */
export function OlderHidden({count}:{count:number}){const {lang}=useLab();return <p role="note">{lang==="fr"?`${count} anciennes demandes terminées ne sont pas affichées ici. Ouvrez le patient pour les voir.`:`${count} older finished orders are not shown here. Open the patient to see them.`}</p>;}
export function StaleLine({reload}:{reload:()=>void}){const {t}=useLab();return <EmptyLine kind="failed" onRetry={reload}>{t.refreshFailed}</EmptyLine>;}
export function Tiles({values}:{values:[string,string][]}){
 return <div className={css.tiles}>{values.map(([v,l])=><div key={l} className={css.tile}><b>{v}</b><span>{l}</span></div>)}</div>;
}
/** Whole numbers as the drawing shows them; a value that is not a finite number stays a dash, never a guess. */
export const num=(v:unknown):string=>{const n=typeof v==="number"?v:Number(s(v));return Number.isFinite(n)?String(Math.round(n)):"—";};
/** Minutes as the drawing shows them ("1 h 48", "45 min"); missing stays a dash. */
export function minutes(v:unknown,lang:string):string{
 if(v===null||v===undefined||v==="")return "—";
 const n=typeof v==="number"?v:Number(s(v));if(!Number.isFinite(n))return "—";
 const total=Math.max(0,Math.round(n)),h=Math.floor(total/60),m=total%60;
 return h?(lang==="fr"?`${h} h ${String(m).padStart(2,"0")}`:`${h} h ${m}`):`${m} ${lang==="fr"?"min":"min"}`;
}
export const isToday=(v:unknown,now=new Date()):boolean=>{
 const d=new Date(s(v));return Number.isFinite(d.getTime())&&facilityDay(d,facilityZone())===facilityDay(now,facilityZone());
};
export const sameWeekFrom=(v:unknown,now=new Date()):boolean=>{
 const d=new Date(s(v));if(!Number.isFinite(d.getTime()))return false;
 const day=(x:Date)=>{const t=new Date(facilityDay(x,facilityZone())+"T00:00:00Z");t.setUTCDate(t.getUTCDate()-((t.getUTCDay()+6)%7));return t.getTime();};
 return day(d)===day(now);
};
/** A stored moment as a date-and-time field shows it, on the hospital's clock like every list (this computer's only while the hospital's zone is not known). */
export const toLocal=(iso:string|number)=>{const z=facilityZone();return facilityDay(iso,z)+"T"+facilityClockIn(iso,z);};
export const nowLocal=()=>toLocal(Date.now());
/** What was typed in such a field, as a moment; "" when it is not a date and a time. */
export const fromLocal=(v:string)=>{
 const m=/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)/.exec(v);
 if(!m||!Number.isFinite(Date.parse(m[1]+"T00:00:00Z")))return "";
 return facilityInstant(m[1],m[2]+":"+m[3])??new Date(v).toISOString();
};
export const CODE_OK=/^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$/;
export const NUMERIC=/^-?\d{1,18}(\.\d{1,12})?$/;

export type {StockLot} from "./lab-stock";
let settingsRead:Promise<Row|null>|null=null;
/** The laboratory's settings (GET lab-settings), asked once by all parts of a page that open together; null when they cannot be read. */
export function readLabSettings():Promise<Row|null>{
 if(!settingsRead){const asked=fetch("/api/lab/proxy/lab-settings",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin"}).then(r=>r.ok?r.json() as Promise<Row>:null).catch(()=>null);
  settingsRead=asked;void asked.then(()=>setTimeout(()=>{settingsRead=null;},1000));}
 return settingsRead;
}
/** What the three stores reads gave. null: not read yet, or never read (then `problem` says why). labItems: the items the hospital's own words
 *  mark as laboratory items, with or without a lot. partial: the stores may hold more than one read returns. lowUnread: low stock is unknown. */
export type StoresRead={items:Row[]|null;labItems:Row[]|null;lots:StockLot[]|null;problem:StockProblem|null;partial:boolean;lowUnread:boolean};
/**
 * The laboratory-marked stores lots: the expiry report (every dated lot with its quantity) joined to the reorder report (what is low) and the
 * item list (what the item is called and its unit), all through the operations proxy the stock office uses. A refused read and a failed read are
 * reported as such, never as an empty shelf.
 */
export function useLabStock():StoresRead&{reload:()=>void}{
 const [state,setState]=useState<StoresRead>({items:null,labItems:null,lots:null,problem:null,partial:false,lowUnread:false});
 const load=useCallback(async()=>{
  try{
   // The hospital's own words for a laboratory item (setting m11.reagent_store_categories); the built-in list only when it cannot be read.
   // The item list and the three stores reports are read to their last page (they take an offset), so a long shelf is whole; a list that
   // could not be read to its end still marks the shelf as partial (labShelf).
   const pages=(route:string)=>readEveryPage(offset=>call<Row[]>(route+"limit="+STORES_READ_LIMIT+"&offset="+offset));
   const [chosen,items,all,warned,reorder]=await Promise.all([
    readLabSettings(),
    pages("M22/items?"),
    pages("M22/stores/reports/expiry?withinDays="+ALL_DATED_LOTS_DAYS+"&"),
    pages("M22/stores/reports/expiry?"),
    pages("M22/stores/reports/reorder?").catch(()=>null),
   ]);
   // Low stock is known only from a reorder report read to its end; warned lots not read to their end only leave some lots unmarked as expiring, which the partial note covers.
   const shelf=labShelf(items.rows,all.rows,warned.rows,reorder?.complete?reorder.rows:null,labMarker(chosen?.reagentStoreCategories),all.complete&&warned.complete,items.complete);
   setState({...shelf,partial:shelf.partial||!items.complete||!all.complete||!warned.complete,problem:null});
  }catch(e){const problem=stockProblem(e instanceof OperationsError?e.status:0);setState(prev=>({...prev,problem}));}
 },[]);
 useEffect(()=>{void load();},[load]);
 return {...state,reload:()=>void load()};
}
