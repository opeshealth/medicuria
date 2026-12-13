"use client";
/**
 * Pieces drawn the same way on the results inbox and the orders page (2-doctor.html <GAP4> header, <DOCX> lists and charts, <FLW> steps):
 * page header, tabs, the list card (search, "Showing a–b of n", 8 rows a page, sortable headings), the ring and bar charts, the patient cell,
 * progress steps, a disabled drawn button with its reason for screen readers, and the read-state lines. No data, no rule: display only.
 */
import {useEffect,useId,useMemo,useState,type ReactNode} from "react";
import {CircleAlert,Lock,RefreshCw,User,WifiOff,type LucideIcon} from "lucide-react";
import d from "../drawing.module.css";
import p from "./page.module.css";

export const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
export type Lang="en"|"fr";
export const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
/** The drawing's chart colours (DOCX const C). */
export const C=["#073656","#1D6FB8","#2E8B57","#B7791F","#6D4FB0","#B42318"];

export function PageHead({icon:I,title,line,actions,id}:{icon:LucideIcon;title:string;line:string;actions?:ReactNode;id:string}){
 return <header className={p.head}><span className={p.tile} aria-hidden="true"><I/></span>
  <div className={p.headText}><h1 id={id}>{title}</h1><p>{line}</p></div>{actions&&<div className={p.headActs}>{actions}</div>}</header>;
}

export type TabDef<K extends string>={key:K;label:string;icon:LucideIcon;count?:number;why?:string;note?:string};
/** Drawn tab buttons ("To review (7)"): a pressed button per list; a tab whose list has no read is disabled and says why. */
export function Tabs<K extends string>({label,tabs,active,onChange}:{label:string;tabs:TabDef<K>[];active:K;onChange:(k:K)=>void}){
 const id=useId();
 return <div className={p.tabs} role="group" aria-label={label}>{tabs.map(t=>{const I=t.icon;return <span key={t.key} style={{display:"contents"}}>
  <button type="button" className={cx(p.tab,active===t.key&&p.tabOn)} aria-pressed={active===t.key} disabled={!!t.why} aria-describedby={t.why||t.note?id+t.key:undefined}
   onClick={()=>onChange(t.key)}><I aria-hidden="true"/>{t.label}{t.count===undefined?"":` (${t.count})`}</button>
  {(t.why||t.note)&&<span id={id+t.key} className="visually-hidden">{t.why||t.note}</span>}</span>;})}</div>;
}

/** A drawn button that has no working service yet: kept in its drawn place, disabled, the reason read out (aria-describedby). */
export function Disabled({icon:I,label,why,className}:{icon?:LucideIcon;label:ReactNode;why:string;className?:string}){
 const id=useId();
 return <><button type="button" className={cx(d.sm,className)} disabled aria-describedby={id}>{I&&<I aria-hidden="true"/>}{label}</button><span id={id} className="visually-hidden">{why}</span></>;
}

/** "Female · 47 years"; a sex that is not recorded says so (AGENTS 1), an unknown age is left out. */
export function facts(who:{sex?:string|null;age?:number|null}|undefined,w:{female:string;male:string;notRecorded:string;years:string;year:string}):string{
 if(!who)return "";
 const s=String(who.sex??"").toLowerCase();
 const sex=s==="female"||s==="f"?w.female:s==="male"||s==="m"?w.male:w.notRecorded;
 return who.age!=null&&who.age>=0?sex+" · "+who.age+" "+(who.age===1?w.year:w.years):sex;
}
export function Who({name,line}:{name:string;line:string}){
 return <span className={p.who}><span className={p.face} aria-hidden="true"><User/></span><span><b className={d.n}>{name}</b><small className={d.small}>{line}</small></span></span>;
}

export type Col<R>={key:string;label:string;icon:LucideIcon;cell:(r:R,i:number)=>ReactNode;sort?:(r:R)=>string|number;primary?:boolean;time?:boolean;action?:boolean};
/** The drawn list: search, "Showing a–b of n", 8 rows a page with page buttons, sortable headings (aria-sort), rows as list-rows. */
export function List<R>({caption,rows,cols,rowKey,text,w,onRow}:{caption:string;rows:R[];cols:Col<R>[];rowKey:(r:R)=>string;text:(r:R)=>string;
 w:{search:string;showing:string;nothing:string;page:string;sort:string};onRow?:(r:R)=>void}){
 const [q,setQ]=useState(""),[sort,setSort]=useState<{c:number;dir:1|-1}|null>(null),[pg,setPg]=useState(1);
 const shown=useMemo(()=>{
  const f=q.trim().toLocaleLowerCase();
  const l=rows.filter(r=>!f||text(r).toLocaleLowerCase().includes(f));
  const s=sort&&cols[sort.c]?.sort;
  return s?[...l].sort((a,b)=>{const x=s(a),y=s(b);return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),undefined,{numeric:true}))*sort.dir;}):l;
 },[rows,q,sort,cols,text]);
 const pages=Math.max(1,Math.ceil(shown.length/8)),page=Math.min(pg,pages);
 useEffect(()=>{if(pg>pages)setPg(pages);},[pg,pages]);
 const slice=shown.slice((page-1)*8,page*8);
 return <>
  <div className={p.bar}>
   <input className={cx(d.in,p.search)} type="search" placeholder={w.search} aria-label={w.search} value={q} onChange={e=>{setQ(e.target.value);setPg(1);}}/>
   <span className={p.showing} role="status" aria-live="polite">{shown.length?fill(w.showing,{a:(page-1)*8+1,b:Math.min(page*8,shown.length),n:shown.length}):w.nothing}</span>
   {pages>1&&<span className={p.pager}>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={cx(d.sm,i+1===page&&d.p)} aria-current={i+1===page?"page":undefined}
    aria-label={fill(w.page,{n:i+1})} onClick={()=>setPg(i+1)}>{i+1}</button>)}</span>}
  </div>
  <div className="list-rows-wrap"><table className={cx(d.tb,"list-rows",p.list)}>
   <caption className="visually-hidden">{caption}</caption>
   <thead><tr>{cols.map((c,i)=>{const I=c.icon;const on=sort?.c===i;
    return <th key={c.key} scope="col" aria-sort={on?(sort!.dir>0?"ascending":"descending"):undefined}>
     {c.sort?<button type="button" title={w.sort} onClick={()=>setSort(s=>s?.c===i?{c:i,dir:s.dir===1?-1:1}:{c:i,dir:1})}><I aria-hidden="true"/>{c.label}</button>:<><I aria-hidden="true"/>{c.label}</>}</th>;})}</tr></thead>
   <tbody>{slice.map((r,i)=><tr key={rowKey(r)} onClick={onRow?e=>{if(!(e.target as Element).closest("button,a,input,select,textarea,label"))onRow(r);}:undefined} style={onRow?{cursor:"pointer"}:undefined}>
    {cols.map(c=><td key={c.key} data-label={c.action?undefined:c.label} data-primary={c.primary?"":undefined} data-time={c.time?"":undefined} data-action={c.action?"":undefined}>{c.cell(r,(page-1)*8+i)}</td>)}</tr>)}</tbody>
  </table></div>
 </>;
}

export function Card({icon:I,title,id,children}:{icon:LucideIcon;title:string;id:string;children:ReactNode}){
 return <section className={p.card} aria-labelledby={id}><div className={p.cardHead}><h2 id={id} className={p.cardTitle}><span className={p.cardIcon} aria-hidden="true"><I/></span>{title}</h2></div>{children}</section>;
}

/** Ring chart (DOCX ring): one coloured arc per value, the total in the middle, a legend beside it. Nothing to show says so. */
export function Ring({rows,label,none}:{rows:[string,number][];label:string;none:string}){
 const total=rows.reduce((s,x)=>s+x[1],0);
 if(!total)return <p className={d.g}>{none}</p>;
 let o=25;
 const seg=rows.map((x,i)=>{const v=x[1]/total*100,s=<circle key={x[0]} r="15.9" cx="21" cy="21" fill="none" stroke={C[i%6]} strokeWidth="6" strokeDasharray={`${v} ${100-v}`} strokeDashoffset={o}/>;o-=v;return s;});
 return <div className={p.ring}>
  <svg viewBox="0 0 42 42" width="130" height="130" role="img" aria-label={label+": "+rows.map(x=>x[0]+" "+x[1]).join(", ")}>{seg}
   <text x="21" y="22" textAnchor="middle" fontSize="8" fontWeight="700" fill="#172B4D">{total}</text><text x="21" y="28" textAnchor="middle" fontSize="3.6" fill="#526174">{label}</text></svg>
  <ul className={p.legend}>{rows.map((x,i)=><li key={x[0]}><span className={p.sw} style={{background:C[i%6]}} aria-hidden="true"/><span>{x[0]}</span><b>{x[1]}</b></li>)}</ul>
 </div>;
}
/** Bars (DOCX bars): label, a bar against the largest value, the number. */
export function Bars({rows,none}:{rows:[string,number][];none:string}){
 const total=rows.reduce((s,x)=>s+x[1],0),m=Math.max(1,...rows.map(x=>x[1]));
 if(!total)return <p className={d.g}>{none}</p>;
 return <ul className={p.bars}>{rows.map((x,i)=><li key={x[0]}><span>{x[0]}</span><span className={p.track} aria-hidden="true"><span className={p.fill} style={{width:x[1]/m*100+"%",background:C[i%6]}}/></span><b>{x[1]}</b></li>)}</ul>;
}
export function Chart({icon:I,title,children}:{icon:LucideIcon;title:string;children:ReactNode}){
 return <section className={p.chart} aria-label={title}><h3 className={p.chartTitle}><I aria-hidden="true"/>{title}</h3>{children}</section>;
}

/** FLW steps: one circle per step (done in navy), thin links between, the current step's words under them. */
export function Steps({steps,at,label}:{steps:[LucideIcon,string][];at:number;label:string}){
 return <span style={{display:"block"}}>
  <ol className={p.steps} aria-label={label}>{steps.map(([I,s],j)=><li key={s} style={{display:"contents"}}>
   <span className={cx(p.dot,j<=at&&p.dotOn)} title={s}><I aria-hidden="true"/><span className="visually-hidden">{s}{j<=at?" ✓":""}</span></span>
   {j<steps.length-1&&<span className={cx(p.link,j<at&&p.linkOn)} aria-hidden="true"/>}</li>)}</ol>
  <small className={d.small}>{label}</small></span>;
}

/** The drawing's screen states (DOCX states): loading, could not load (with Try again), not allowed, offline. */
export type Phase="reading"|"ready"|"failed"|"login"|"denied"|"off";
export function ScreenState({kind,w,onRetry}:{kind:"reading"|"failed"|"denied"|"login";w:{loading:string;couldNot:string;couldNotLine:string;tryAgain:string;notAllowed:string;notAllowedLine:string;signedOut:string};onRetry:()=>void}){
 if(kind==="reading")return <div role="status" aria-label={w.loading}><div className={p.skel} style={{height:60}}/><div className={p.skel}/><div className={p.skel} style={{height:320}}/><p className={d.g}>{w.loading}</p></div>;
 if(kind==="denied")return <div role="status" className={p.msg}><Lock aria-hidden="true"/><b>{w.notAllowed}</b><p className={d.g}>{w.notAllowedLine}</p></div>;
 return <div role="alert" className={p.msg}><CircleAlert aria-hidden="true"/><b>{kind==="login"?w.signedOut:w.couldNot}</b><p className={d.g}>{w.couldNotLine}</p>
  <button type="button" className={cx(d.sm,d.p)} style={{marginTop:14}} onClick={onRetry}><RefreshCw aria-hidden="true"/>{w.tryAgain}</button></div>;
}
export function useOnline(){
 const [on,setOn]=useState(true);
 useEffect(()=>{const f=()=>setOn(navigator.onLine);f();window.addEventListener("online",f);window.addEventListener("offline",f);return()=>{window.removeEventListener("online",f);window.removeEventListener("offline",f);};},[]);
 return on;
}
export function Offline({text}:{text:string}){return <div role="status" className={p.offline}><WifiOff aria-hidden="true"/>{text}</div>;}
/** One line per part that could not be read or is refused: never shown as an empty list. */
export function ReadLines({failed,denied}:{failed:string|null;denied:string|null}){
 return <div aria-live="polite">{failed&&<p role="alert" className={p.failed}><CircleAlert aria-hidden="true"/>{failed}</p>}{denied&&<p className={p.denied}><Lock aria-hidden="true"/>{denied}</p>}</div>;
}
