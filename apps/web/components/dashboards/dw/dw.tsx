"use client";
/**
 * The drawing's own building blocks (head, card, kpis, table, pill, bars, timeline, empty) as React, emitting the drawing's class names so its scoped sheet
 * (styles/drawn/<n>-<name>.css, wrapped in .dw-<n>) applies as drawn. The caller imports that sheet BEFORE this file so the overrides below it win.
 * Data and every command come from the screens; nothing here invents a figure.
 */
import type {CSSProperties,ReactNode} from "react";
import type {LucideIcon} from "lucide-react";
import {CircleCheck} from "lucide-react";
import {Dw10} from "../../drawn/Dw10";
import {Dw12} from "../../drawn/Dw12";
import {useFacilityProfile} from "../../../lib/facility-profile";
import m from "./dw.module.css";

export const dwm=m;
export type PillTone="crit"|"urg"|"warn"|"ok"|"rou"|"off";

/** The wrapper of a drawn screen: dw-<n> carries the drawing's tokens and every rule. `home` puts the hospital seal behind the screen (facility setting). */
export function Dw({n,home,children,attrs}:{n:"10"|"12";home?:boolean;children:ReactNode;attrs?:Record<string,string>}){
 const fp=useFacilityProfile();
 const seal=home&&fp?.values?.sealBase64&&fp.values.sealMediaType?`url(data:${fp.values.sealMediaType};base64,${fp.values.sealBase64})`:null;
 const W=n==="10"?Dw10:Dw12;
 return <W className={m.root}><div className={seal?m.glass:undefined} data-seal-home={seal?"":undefined} style={seal?{"--hospital-seal":seal} as CSSProperties:undefined} {...attrs}>{children}</div></W>;
}
export const Head=({icon:I,title,sub,children}:{icon:LucideIcon;title:string;sub:ReactNode;children?:ReactNode})=>
 <div className="cx-head"><div className="cx-title"><span className="cx-mark"><I aria-hidden="true"/></span><div><h1>{title}</h1><p>{sub}</p></div></div><div className="cx-acts">{children}</div></div>;
export const Card=({title,extra,id,children}:{title?:ReactNode;extra?:ReactNode;id?:string;children:ReactNode})=>
 <div className="cx-card" role="region" aria-labelledby={title&&id?id:undefined}>{title&&<div className="ch"><h2 id={id}>{title}</h2>{extra}</div>}{children}</div>;
export type Kpi={label:string;value:ReactNode;icon:LucideIcon;tone?:"ok"|"warn"|"urg"|"off";hint?:string;go?:()=>void};
export const Kpis=({items}:{items:Kpi[]})=><div className="cx-kpis">{items.map(k=>{
 const body=<><span><k.icon aria-hidden="true"/></span><div><small>{k.label}</small><b>{k.value}</b>{k.hint&&<small>{k.hint}</small>}</div></>;
 return k.go?<button key={k.label} type="button" className={"cx-kpi"+(k.tone?" "+k.tone:"")} onClick={k.go}>{body}</button>:<div key={k.label} className={"cx-kpi"+(k.tone?" "+k.tone:"")}>{body}</div>;})}</div>;
export const Pill=({tone="rou",icon:I,children}:{tone?:PillTone;icon?:LucideIcon;children:ReactNode})=><span className={"pill "+tone}>{I&&<I aria-hidden="true"/>}{children}</span>;
export const Empty=({children}:{children:ReactNode})=><div className="cx-empty" role="status"><CircleCheck aria-hidden="true"/><b>{children}</b></div>;
export const Bars=({items,empty,fmt}:{items:[string,number][];empty:string;fmt?:(v:number)=>string})=>{
 const max=Math.max(1,...items.map(x=>x[1]));
 return items.length?<div className="bars">{items.map(([l,v])=><div key={l}><span>{l}</span><i><em style={{width:100*v/max+"%"}}/></i><b>{fmt?fmt(v):v}</b></div>)}</div>:<Empty>{empty}</Empty>;
};
export const Timeline=({items,empty}:{items:{key:string;what:string;meta:string;note?:string}[];empty:string})=>items.length
 ?<ul className="tl">{items.map(l=><li key={l.key}><b>{l.what}</b><small>{l.meta}</small>{l.note&&<span>{l.note}</span>}</li>)}</ul>:<Empty>{empty}</Empty>;
/** The drawing's list table: .cx-tb > table.list-rows, each cell wrapped in a div with its heading in data-l (and data-label for the app's phone stacking). */
export function Table({cols,rows,urgent}:{cols:string[];rows:{key:string;cells:ReactNode[];urgent?:boolean}[];urgent?:boolean}){
 return <div className="cx-tb"><table className="list-rows"><thead><tr>{cols.map((c,i)=><th key={i} scope="col">{c||<span className={m.sr}>{" "}</span>}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.key} data-urgent={r.urgent||undefined}>{r.cells.map((c,i)=><td key={i} data-l={cols[i]} data-label={cols[i]} data-primary={i===0?"":undefined}><div>{c}</div></td>)}</tr>)}</tbody></table></div>;
}
export const Chips=({items,value,onChange,label}:{items:{id:string;label:string;n:number|string}[];value:string;onChange:(id:string)=>void;label:string})=>
 <div className="cx-chips" role="group" aria-label={label}>{items.map(c=><button key={c.id} type="button" aria-pressed={value===c.id} onClick={()=>onChange(c.id)}>{c.label}<em>{c.n}</em></button>)}</div>;
export const Tabs=({items,value,onChange,label}:{items:{id:string;label:string;icon:LucideIcon;note?:string}[];value:string;onChange:(id:string)=>void;label:string})=>
 <div className="cx-tabs" role="tablist" aria-label={label}>{items.map(t=><button key={t.id} type="button" role="tab" className={m.tab} aria-selected={value===t.id} onClick={()=>onChange(t.id)}><t.icon aria-hidden="true"/>{t.label}{t.note&&<span className={m.tabNote}>· {t.note}</span>}</button>)}</div>;
