"use client";
/** The drawing's pieces (15-administration-it) used by the hospital areas pages: wrapper, page head, message and tag, with the app's existing props. */
import type {ReactNode} from "react";
import type {LucideIcon} from "lucide-react";
import {Dw15} from "../drawn/Dw15";
import {Ico} from "../identity-and-access/admin-it/ui";
import css from "../identity-and-access/admin-it/admin-it.module.css";

export function Dw({children}:{children:ReactNode}){return <Dw15 className={css.root}>{children}</Dw15>;}
export function DwHead({icon:Icon,title,sub,acts}:{icon:LucideIcon;title:string;sub?:string;acts?:ReactNode}){
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><Icon aria-hidden="true" className={css.ico}/></span><div><h1>{title}</h1>{sub&&<p>{sub}</p>}</div></div>{acts&&<div className="cx-acts">{acts}</div>}</div>;
}
export function DwCard({title,icon:Icon,extra,children}:{title:string;icon?:LucideIcon;extra?:ReactNode;children:ReactNode}){
 return <section className="cx-card" aria-label={title}><div className="ch"><h2>{Icon&&<Icon aria-hidden="true" className={css.ico}/>} {title}</h2>{extra}</div>{children}</section>;
}
export function Msg({kind,message,onRetry,retryLabel}:{kind:string;lang?:string;message:string;onRetry?:()=>void;retryLabel?:string}){
 const name=kind==="loading"?"loader":kind==="empty"?"circle-check":kind==="denied"?"ban":"alert-circle";
 return <div className="cx-empty" role={kind==="loading"||kind==="empty"?"status":"alert"}><Ico name={name}/><b>{message}</b>
  {onRetry&&<button type="button" className="button-secondary b" onClick={onRetry}><Ico name="refresh"/><span>{retryLabel}</span></button>}</div>;
}
export function Tag({tone,children}:{tone?:string;icon?:LucideIcon;children:ReactNode}){
 const c=tone==="urgent"?"urg":tone==="good"?"ok":tone==="warning"?"warn":tone==="info"?"rou":css.off;
 return <span className={"pill "+c}>{children}</span>;
}
