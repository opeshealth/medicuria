"use client";
/**
 * The drawn HR and payroll kit. It emits the class names and structure of 9-hr.html and 11-payroll.html (cx-head, cx-card, cx-chips,
 * cx-bar, cx-tb > table.list-rows, pill, cx-form, cx-pages, cx-who) inside a `.dw-9` / `.dw-11` wrapper, so the generated, scoped copies of
 * the drawings' own CSS (styles/drawn/*.css, never edited) style it. Only the few app rules that differ from the drawing live in dw.module.css.
 */
import {Dw9} from "../../drawn/Dw9";
import {Dw11} from "../../drawn/Dw11";
import {ChevronLeft,ChevronRight,CircleCheck,Search,type LucideIcon} from "lucide-react";
import {Fragment,type ReactNode} from "react";
import styles from "./dw.module.css";

export type Drawing=9|11;
export type PillTone="ok"|"warn"|"urg"|"rou";

/** Tone from the stored status, never from the word (COLOURS.md). The drawing paints a grey status as `rou`. */
export function pillTone(tone:"info"|"ok"|"warn"|"danger"|"critical"|"neutral"):PillTone{
 return tone==="ok"?"ok":tone==="warn"?"warn":tone==="danger"||tone==="critical"?"urg":"rou";
}
export function DwRoot({n,children}:{n:Drawing;children:ReactNode}){
 const Wrap=n===9?Dw9:Dw11;
 return <Wrap className={styles.root}><div className="cx">{children}</div></Wrap>;
}
export function DwHead({title,sub,icon:Icon,acts,id}:{title:string;sub?:string;icon:LucideIcon;acts?:ReactNode;id?:string}){
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><Icon aria-hidden="true"/></span>
  <div><h1 id={id}>{title}</h1>{sub&&<p>{sub}</p>}</div></div>{acts&&<div className="cx-acts">{acts}</div>}</div>;
}
export function DwCard({title,extra,children,label,narrow}:{title?:string;extra?:ReactNode;children:ReactNode;label?:string;narrow?:boolean}){
 return <section className={narrow?"cx-card narrow":"cx-card"} aria-label={label??title}>{title&&<div className="ch"><h2>{title}</h2>{extra}</div>}{children}</section>;
}
export function DwPill({tone,children}:{tone:PillTone;children:ReactNode}){return <span className={`pill ${tone}`}>{children}</span>;}
export function DwChips({label,value,onChange,chips}:{label:string;value:string;onChange:(k:string)=>void;chips:{key:string;label:string;count?:number}[]}){
 return <div className="cx-chips" role="group" aria-label={label}>{chips.map(c=>
  <button key={c.key} type="button" aria-pressed={value===c.key} onClick={()=>onChange(c.key)}>{c.label}{c.count!==undefined&&<em>{c.count}</em>}</button>)}</div>;
}
/** Search, up to two filters and the count: the drawing's `cx-bar fil`. */
export function DwBar({search,onSearch,searchLabel,filters,count}:{search?:string;onSearch?:(v:string)=>void;searchLabel?:string;filters?:ReactNode;count?:ReactNode}){
 return <div className="cx-bar fil">
  {onSearch&&<label className="cx-search"><Search aria-hidden="true" className="icon-md"/><input type="search" maxLength={80} value={search??""} aria-label={searchLabel} placeholder={searchLabel} onChange={e=>onSearch(e.target.value)}/></label>}
  {filters}{count!==undefined&&<span className="cx-count" role="status">{count}</span>}</div>;
}
export function DwSelect({label,value,onChange,children}:{label:string;value:string;onChange:(v:string)=>void;children:ReactNode}){
 return <label className="fsel">{label}<select value={value} onChange={e=>onChange(e.target.value)}>{children}</select></label>;
}
/** `div.cx-tb > table.list-rows`, each cell wrapped as drawn so the phone layout can label it with data-l. */
export function DwTable({cols,rows,keys,label}:{cols:string[];rows:ReactNode[][];keys:string[];label?:string}){
 return <div className="cx-tb"><table className="list-rows" aria-label={label}>
  <thead><tr>{cols.map((c,i)=><th key={i} scope="col">{c}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={keys[i]}>{r.map((c,j)=><td key={j} data-l={cols[j]}><div>{c}</div></td>)}</tr>)}</tbody></table></div>;
}
export function DwPages({page,size,total,onPage,previous,next}:{page:number;size:number;total:number;onPage:(p:number)=>void;previous:string;next:string}){
 const pages=Math.max(1,Math.ceil(total/size));
 if(pages<=1)return null;
 return <div className="cx-pages">
  <button type="button" className="button-secondary b" disabled={page<=0} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/><span>{previous}</span></button>
  <span role="status">{page+1} / {pages}</span>
  <button type="button" className="button-secondary b" disabled={page+1>=pages} onClick={()=>onPage(page+1)}><span>{next}</span><ChevronRight aria-hidden="true"/></button></div>;
}
export function DwEmpty({children}:{children:ReactNode}){return <div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{children}</b></div>;}
/** `photo` is a picture of the staff service (data URL); the initials stand where there is none. */
export function DwWho({name,sub,photo,onOpen}:{name:string;sub?:string;photo?:string;onOpen?:()=>void}){
 const initials=name.split(/[\s,]+/).filter(Boolean).slice(0,2).map(x=>x[0]?.toUpperCase()).join("");
 return <span className="cx-who"><span className="cx-av" aria-hidden="true">{photo?<img src={photo} alt="" style={{width:"100%",height:"100%",objectFit:"cover",borderRadius:"inherit",display:"block"}}/>:initials}</span><span>{onOpen?<button type="button" className="lnk" onClick={onOpen}>{name}</button>:<b>{name}</b>}{sub&&<small>{sub}</small>}</span></span>;
}
export function DwKv({rows}:{rows:[string,ReactNode][]}){return <dl className="cx-kv">{rows.map(([k,v])=><Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>;}
/** Drawn form field: `label > span + control`. */
export function DwField({label,required,hint,children}:{label:string;required?:boolean;hint?:string;children:ReactNode}){
 return <label><span>{label}{required?" *":""}</span>{children}{hint&&<small className="fnote">{hint}</small>}</label>;
}
export function DwNote({tone,children}:{tone?:"warn"|"urg"|"ok";children:ReactNode}){
 return <div className={tone?`cx-note ${tone}`:"cx-note"} role={tone==="urg"?"alert":"status"}>{children}</div>;
}
export function DwRow({children,end}:{children:ReactNode;end?:boolean}){return <div className={end?"cx-row end":"cx-row"}>{children}</div>;}
export function DwTools({children}:{children:ReactNode}){return <div className="listtools">{children}</div>;}

