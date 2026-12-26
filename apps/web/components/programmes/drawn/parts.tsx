"use client";
/** The drawing's own building blocks (19-health-programmes.html: head, card, kv, table, empty, bars, tl, crumb) as React, with the drawing's class names. */
import Link from "next/link";
import {Fragment,type ReactNode} from "react";
import {CircleCheck,RotateCw} from "lucide-react";
import {iconOf} from "./icons";
import {stateLabel} from "../../../lib/programmes/drawn/connectors.ts";
import {W} from "../../../lib/programmes/drawn/words";
import type {Lang} from "../../../lib/programmes/drawn/logic.ts";
import type {Phase} from "./useRead";
import css from "./drawn.module.css";

export const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

export function Head({icon,title,sub,children}:{icon:string;title:string;sub?:string;children?:ReactNode}){
 const I=iconOf(icon);
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark" aria-hidden="true"><I/></span><div><h1>{title}</h1>{sub&&<p>{sub}</p>}</div></div><div className="cx-acts">{children}</div></div>;
}
export const Card=({title,extra,children}:{title?:ReactNode;extra?:ReactNode;children:ReactNode})=>
 <div className="cx-card">{title&&<div className="ch"><h2>{title}</h2>{extra}</div>}{children}</div>;
export const Empty=({text}:{text:string})=><div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{text}</b></div>;
export const Kv=({rows}:{rows:[string,ReactNode][]})=><dl className="cx-kv">{rows.map(([k,v],i)=><Fragment key={i}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>;
export const Bars=({rows,empty}:{rows:[string,number][];empty:string})=>{
 const m=Math.max(1,...rows.map(x=>x[1]));
 return rows.length?<div className="bars">{rows.map(([l,v])=><div key={l}><span>{l}</span><i><em style={{width:100*v/m+"%"}}/></i><b>{v}</b></div>)}</div>:<Empty text={empty}/>;
};
export const Timeline=({items,empty}:{items:{at:string;what:string;note?:string}[];empty:string})=>
 items.length?<ul className="tl">{items.map((l,i)=><li key={i}><b>{l.what}</b><small>{l.at}</small>{l.note&&<span>{l.note}</span>}</li>)}</ul>:<Empty text={empty}/>;
export function Pill({st,lang}:{st:string;lang:Lang}){const s=stateLabel(st,lang);return <span className={cx("pill",s.tone)}>{s.text}</span>;}
export const Crumb=({label,href,id}:{label:string;href:string;id:string})=><p className="crumb"><Link className="lnk" href={href}>{label}</Link> / {id}</p>;
export const NotConnected=({lang,why}:{lang:Lang;why:string})=><p className={css.nc} role="status">{W[lang].notConnectedLine}{why}</p>;

/** What the reading of a list said when it was not a list: never shown as empty. */
export function ReadNotice({phase,lang,retry}:{phase:Phase;lang:Lang;retry:()=>void}){
 const w=W[lang];
 if(phase==="ready"||phase==="none")return null;
 if(phase==="loading")return <p className={css.busy} role="status">{w.loading}</p>;
 const words=phase==="login"?w.login:phase==="denied"?w.denied:phase==="off"?w.off:phase==="offline"?w.offline:phase==="owner"?w.owner:w.unread;
 // A list that is not this job's, or not switched on, is a plain fact and not a fault.
 return <p className={phase==="denied"||phase==="off"?css.busy:css.bad} role="status">{words}{phase!=="denied"&&phase!=="off"&&<button type="button" className="button-secondary b" onClick={retry}><RotateCw aria-hidden="true"/><span>{w.retry}</span></button>}</p>;
}

