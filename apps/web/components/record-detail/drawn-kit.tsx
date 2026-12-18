"use client";
/**
 * The one-record pages in the look of the drawing each belongs to. RecordPage puts the page inside the drawing's wrapper (Dw1 billing, Dw5 pharmacy, Dw6 laboratory,
 * Dw7 stores, Dw8 imaging) and sets the vocabulary of that drawing: "cx" (billing and stores: .cx-head, .cx-card, .cx-kv, .cx-tb, .pill), "nt" (pharmacy and
 * laboratory: .nt-head, .nt-card, .nt-tb, .nt-t, inside #nt-root) or "img" (imaging: .ph, .card, .kv, .tl, .pill). Panel, Badge, StateMessage and WorklistTable
 * here take the props of the kit components they replace and draw the same thing in that vocabulary; outside a drawing they are the kit components themselves,
 * so a record page that has no drawing yet looks as it did. Nothing here reads or decides anything.
 */
import Link from "next/link";
import {createContext,useContext,type ComponentType,type ReactNode,type SVGProps} from "react";
import {AlertTriangle,CircleCheck,Clock,Lock,LogIn,CloudOff,RefreshCw,type LucideIcon} from "lucide-react";
import {Badge as KitBadge,Panel as KitPanel,StateMessage as KitStateMessage,WorklistTable as KitWorklistTable,type Column,type StateProps,type Tone} from "../dashboards/kit";
import {Dw1} from "../drawn/Dw1";
import {Dw2} from "../drawn/Dw2";
import {Dw5} from "../drawn/Dw5";
import {Dw6} from "../drawn/Dw6";
import {Dw7} from "../drawn/Dw7";
import {Dw8} from "../drawn/Dw8";
import styles from "./drawn-detail.module.css";

export type Variant="cx"|"nt"|"img";
export type DrawingNumber=1|2|5|6|7|8;
type Icon=ComponentType<SVGProps<SVGSVGElement>>|LucideIcon;
const VariantContext=createContext<Variant|null>(null);
export const useVariant=()=>useContext(VariantContext);
/** The drawing of each record kind that has one. A kind that is not listed keeps its page as it was. */
export const DRAWING_OF:Partial<Record<string,{drawing:DrawingNumber;variant:Variant}>>={
 invoice:{drawing:1,variant:"cx"},payment:{drawing:1,variant:"cx"},labOrder:{drawing:6,variant:"nt"},prescription:{drawing:5,variant:"nt"},medicine:{drawing:5,variant:"nt"},
 imagingRequest:{drawing:8,variant:"img"},stockItem:{drawing:7,variant:"cx"},
};
const WRAP:Record<DrawingNumber,ComponentType<{children:ReactNode;className?:string}>>={1:Dw1,2:Dw2,5:Dw5,6:Dw6,7:Dw7,8:Dw8};
/** The drawing's wrapper around a page; the pharmacy and laboratory vocabulary also needs the #nt-root the drawings give their page. */
export function DrawnFrame({drawing,variant,children}:{drawing:DrawingNumber;variant:Variant;children:ReactNode}){
 const W=WRAP[drawing];
 return <VariantContext.Provider value={variant}><W className={styles.root}>{variant==="nt"?<div id="nt-root" className={styles.nt}>{children}</div>:children}</W></VariantContext.Provider>;
}

const PILL:Record<Tone,string>={good:"ok",warning:"warn",urgent:"urg",info:"info"};
const NT_TAG:Record<Tone,string>={good:"ok",warning:"act",urgent:"urg",info:"act"};

export function Badge({tone,icon:I,children}:{tone?:Tone;icon?:Icon;children:ReactNode}){
 const v=useVariant();
 if(!v)return <KitBadge tone={tone} icon={I as never}>{children}</KitBadge>;
 if(v==="nt")return <i className={"nt-t "+(tone?NT_TAG[tone]:"")}>{children}</i>;
 return <span className={"pill "+(tone?PILL[tone]:"rou")}>{children}</span>;
}

export function Panel({title,description,icon:I,action,tone,span,headingLevel,id,children}:{title:string;description?:string;icon?:Icon;action?:ReactNode;tone?:"urgent";span?:number;headingLevel?:2|3;id?:string;children:ReactNode}){
 const v=useVariant();
 if(!v)return <KitPanel title={title} description={description} icon={I as never} action={action} tone={tone} span={span as never} headingLevel={headingLevel} id={id}>{children}</KitPanel>;
 const H=headingLevel===3?"h3":"h2";
 if(v==="nt")return <section className="nt-card" id={id}><div className={styles.cardHead}><H>{title}</H>{action}</div>{description&&<p className="nt-note">{description}</p>}{children}</section>;
 if(v==="img")return <section className="card" id={id}><header><H>{title}</H>{action}</header>{description&&<p>{description}</p>}{children}</section>;
 return <section className={"cx-card"+(tone==="urgent"?" "+styles.urgent:"")} id={id}><div className="ch"><H>{title}</H>{action}</div>{description&&<p className="fnote">{description}</p>}{children}</section>;
}

const STATE_ICON:Record<StateProps["kind"],Icon>={loading:Clock,empty:CircleCheck,unavailable:CloudOff,error:AlertTriangle,denied:Lock,login:LogIn};
export function StateMessage(p:StateProps){
 const v=useVariant();
 if(!v)return <KitStateMessage {...p}/>;
 const I=STATE_ICON[p.kind],bad=p.kind==="error"||p.kind==="unavailable"||p.kind==="denied"||p.kind==="login";
 const retry=p.onRetry&&<button type="button" className={(v==="nt"?"nt-b":"button-secondary b")} onClick={p.onRetry}><RefreshCw aria-hidden="true"/>{p.retryLabel??(p.lang==="fr"?"Réessayer":"Try again")}</button>;
 const body=<>{p.title&&<b>{p.title} </b>}{p.message}</>;
 if(bad){
  if(v==="nt")return <p className="nt-err" style={{color:"var(--danger)"}} role={p.kind==="error"?"alert":"status"}><I aria-hidden="true" style={{display:"inline-block",verticalAlign:"middle",marginInlineEnd:6}}/> {body} {retry}{p.action}</p>;
  return <div className="crit" role={p.kind==="error"?"alert":"status"}><I aria-hidden="true"/><div>{body}</div>{retry}{p.action}</div>;
 }
 if(v==="nt")return <p className="nt-note" role="status" aria-busy={p.kind==="loading"||undefined}>{body}</p>;
 return <div className="cx-empty" role="status" aria-busy={p.kind==="loading"||undefined}><I aria-hidden="true"/><b>{body}</b></div>;
}

/** A drawn table: the cells of every row, with the column words kept for the phone cards. */
export function DrawnTable({caption,heads,children}:{caption:string;heads:{key:string;label:string}[];children:ReactNode}){
 const v=useVariant();
 const table=<table className={v==="nt"?"nt-tb":"list-rows"} aria-label={caption}><thead><tr>{heads.map(h=><th key={h.key} scope="col">{h.label}</th>)}</tr></thead><tbody>{children}</tbody></table>;
 return v==="nt"?<div className="nt-scroll">{table}</div>:v==="img"?<div className="scroll">{table}</div>:<div className="cx-tb">{table}</div>;
}
export function WorklistTable<Row>(p:{caption:string;columns:Column<Row>[];rows:Row[];rowKey:(row:Row)=>string;rowTone?:(row:Row)=>Tone|undefined;stackOnPhone?:boolean;clinical?:boolean;state?:StateProps}){
 const v=useVariant();
 if(!v)return <KitWorklistTable {...p}/>;
 if(p.state)return <StateMessage {...p.state}/>;
 return <DrawnTable caption={p.caption} heads={p.columns.map(c=>({key:c.key,label:c.label}))}>
  {p.rows.map(r=><tr key={p.rowKey(r)} className={p.rowTone?.(r)==="urgent"?"hot":undefined}>{p.columns.map(c=><td key={c.key} data-l={c.label} data-label={c.label}><div>{c.render(r)}</div></td>)}</tr>)}
 </DrawnTable>;
}

/** The drawn page head: icon tile and title (cx), title and line (nt) or icon and title (img); the actions on the right. */
export function DrawnHead({icon:I,title,lead,actions}:{icon:Icon;title:string;lead?:string;actions?:ReactNode}){
 const v=useVariant();
 if(v==="nt")return <div className="nt-head"><div><h1>{title}</h1>{lead&&<small>{lead}</small>}</div>{actions&&<div className="nt-tabs">{actions}</div>}</div>;
 if(v==="img")return <div className="ph"><div><h1><I aria-hidden="true"/>{title}</h1>{lead&&<p>{lead}</p>}</div>{actions&&<div className="row">{actions}</div>}</div>;
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark" aria-hidden="true"><I/></span><div><h1>{title}</h1>{lead&&<p>{lead}</p>}</div></div>{actions&&<div className="cx-acts">{actions}</div>}</div>;
}
/** The way back to the list the record is opened from. */
export function DrawnBack({href,label,icon:I}:{href:string;label:string;icon:Icon}){
 const v=useVariant();
 return <p className={styles.back}><Link className={v==="nt"?"nt-b":"button-secondary b"} href={href}><I aria-hidden="true"/><span>{label}</span></Link></p>;
}
/** Facts of the record as the drawing lists a label and its value. */
export function DrawnFacts({facts}:{facts:{label:string;value:ReactNode}[]}){
 const v=useVariant();
 return <dl className={v==="nt"?undefined:v==="img"?"kv":"cx-kv"}>{facts.map(f=>v==="img"?<div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>:<Pair key={f.label} k={f.label} v={f.value}/>)}</dl>;
}
function Pair({k,v}:{k:string;v:ReactNode}){return <><dt>{k}</dt><dd>{v}</dd></>;}
/** The history of the record, oldest first. */
export function DrawnTimeline({events}:{events:{key:string;when:string;title:string;detail?:string}[]}){
 const v=useVariant();
 return <ul className={v==="nt"?styles.ntTimeline:"tl"}>{events.map(e=><li key={e.key}><b>{e.title}</b><small>{e.when}</small>{e.detail&&<span>{e.detail}</span>}</li>)}</ul>;
}
/** A row of related links. */
export function DrawnLinks({links}:{links:{href:string;label:string;onClick?:()=>void}[]}){
 const v=useVariant();
 return <div className={v==="img"?"row":v==="nt"?"nt-tabs":"cx-row"}>{links.map(l=><Link key={l.href+l.label} className={v==="nt"?"nt-b":"button-secondary b"} href={l.href} onClick={l.onClick}><span>{l.label}</span></Link>)}</div>;
}
