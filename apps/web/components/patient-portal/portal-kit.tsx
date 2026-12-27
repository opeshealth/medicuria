"use client";
/**
 * Building blocks of the patient portal as the owner drew it (20-patient-portal-staff-phone.html): they emit the drawing's own markup and class
 * names, styled by the verbatim scoped sheet that <Dw20> loads. Nothing here reads or decides anything: a screen passes its rows in, and a drawn
 * block whose data no service gives yet says so on one honest "Not connected" line instead of showing made-up rows.
 */
import {Fragment,useId,useState,type ComponentType,type ReactNode,type SVGProps} from "react";
import {Ban,BellRing,BookUser,CalendarDays,CalendarPlus,ChartColumn,Check,CircleCheck,CircleHelp,Clock,Download,House,IdCard,MessagesSquare,Pencil,Play,Plus,Printer,QrCode,ReceiptText as Receipt,Rocket,Search,Settings,TriangleAlert,Tv,Users,X,Bell,FileText,HeartPulse,Smartphone,Tablet,CloudOff,Info,Paperclip,Undo2,Send,Forward,Eye,LogOut,User,Menu} from "lucide-react";
import styles from "./portal-drawn.module.css";

export type Icon=ComponentType<SVGProps<SVGSVGElement>>;
export type Lang="en"|"fr";
export type Tone="rou"|"ok"|"warn"|"urg";
export const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
/** The drawing's Tabler icon names as their Lucide equivalents, one stroke width. */
export const ICONS:Record<string,Icon>={home:House,"file-text":FileText,"calendar-plus":CalendarPlus,calendar:CalendarDays,messages:MessagesSquare,users:Users,receipt:Receipt,settings:Settings,
 "chart-bar":ChartColumn,bell:Bell,"help-circle":CircleHelp,"bell-ringing":BellRing,"device-tablet":Tablet,"device-tv":Tv,qrcode:QrCode,"mail-forward":Forward,rocket:Rocket,"id-badge":IdCard,"address-book":BookUser,
 "cloud-off":CloudOff,"device-mobile":Smartphone,"report-medical":HeartPulse,"alert-triangle":TriangleAlert,eye:Eye,logout:LogOut,user:User,menu:Menu,check:Check,pencil:Pencil,printer:Printer,paperclip:Paperclip,plus:Plus,download:Download,
 "player-play":Play,x:X,clock:Clock,"circle-check":CircleCheck,search:Search,info:Info,"arrow-back-up":Undo2,send:Send,ban:Ban};
export function Ico({name,className}:{name:string;className?:string}){const I=ICONS[name]??FileText;return <I aria-hidden="true" className={className}/>;}

/** Drawn page head: icon tile, h1, the line under it, actions on the right. */
export function Head({icon,title,sub,actions}:{icon:string;title:ReactNode;sub?:ReactNode;actions?:ReactNode}){
 return <div className="cx-head" data-drawn-head=""><div className="cx-title"><span className="cx-mark" aria-hidden="true"><Ico name={icon}/></span><div><h1>{title}</h1>{sub&&<p>{sub}</p>}</div></div>{actions&&<div className="cx-acts">{actions}</div>}</div>;
}
export function Card({title,extra,children,id}:{title:ReactNode;extra?:ReactNode;children:ReactNode;id?:string}){
 const auto=useId(),hid=id??auto;
 return <section className="cx-card" aria-labelledby={hid}><div className="ch"><h2 id={hid}>{title}</h2>{extra}</div>{children}</section>;
}
export function Kv({rows}:{rows:[ReactNode,ReactNode][]}){return <dl className="cx-kv">{rows.map(([k,v],i)=><Fragment key={i}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>;}
export function Pill({tone="rou",children}:{tone?:Tone;children:ReactNode}){return <span className={"pill "+tone}>{children}</span>;}
export function Empty({children,icon="circle-check"}:{children:ReactNode;icon?:string}){return <div className="cx-empty" role="status"><Ico name={icon}/><b>{children}</b></div>;}
/** The one honest line where the drawing shows rows or buttons that no service gives yet. */
export function NotConnected({title,children}:{title:string;children:ReactNode}){
 return <div className={cx("cx-note warn",styles.notConnected)} role="status" data-not-connected=""><Info aria-hidden="true"/><div><b>{title}</b> {children}</div></div>;
}
export function Rule({title,children}:{title:string;children:ReactNode}){return <div className="crit" role="note"><TriangleAlert aria-hidden="true"/><div><b>{title}</b><span>{children}</span></div></div>;}
export function Crumb({label,id,onBack}:{label:string;id:string;onBack:()=>void}){return <p className="crumb"><button type="button" className="lnk" onClick={onBack}>{label}</button> / {id}</p>;}
export function Timeline({events,empty}:{events:{key:string;what:ReactNode;small?:ReactNode;note?:ReactNode}[];empty:string}){
 if(!events.length)return <Empty>{empty}</Empty>;
 return <ul className="tl">{events.map(e=><li key={e.key}><b>{e.what}</b>{e.small&&<small>{e.small}</small>}{e.note&&<span>{e.note}</span>}</li>)}</ul>;
}
/** A drawn button: .b with the Tabler icon as Lucide and its words. Primary or secondary. */
export function Btn({label,icon,primary,onClick,disabled,why,type="button",busy,pressed}:{label:string;icon?:string;primary?:boolean;onClick?:()=>void;disabled?:boolean;why?:string;type?:"button"|"submit";busy?:boolean;pressed?:boolean}){
 return <button type={type} className={cx(primary?"button-primary":"button-secondary","b")} onClick={onClick} disabled={disabled||busy} aria-pressed={pressed} title={disabled&&why?why:undefined} aria-description={disabled&&why?why:undefined}>{icon&&<Ico name={icon}/>}<span>{label}</span></button>;
}
export function Kpis({items,label}:{items:{key:string;label:string;value:ReactNode;icon:string;tone?:"ok"|"warn"|"urg";onClick?:()=>void}[];label:string}){
 return <div className="cx-kpis" role="group" aria-label={label}>{items.map(k=>{const body=<><span aria-hidden="true"><Ico name={k.icon}/></span><div><small>{k.label}</small><b>{k.value}</b></div></>;
  return k.onClick?<button key={k.key} type="button" className={cx("cx-kpi",k.tone)} onClick={k.onClick}>{body}</button>:<div key={k.key} className={cx("cx-kpi",k.tone)}>{body}</div>;})}</div>;
}
export function Bars({rows,empty}:{rows:[string,number][];empty:string}){
 const max=Math.max(1,...rows.map(r=>r[1]));
 if(!rows.length)return <Empty>{empty}</Empty>;
 return <div className="bars">{rows.map(([l,v])=><div key={l}><span>{l}</span><i><b style={{width:(100*v/max)+"%"}}/></i><em>{v}</em></div>)}</div>;
}

export type Col<T>={label:string;render:(row:T)=>ReactNode};
export type Chip={key:string;label:string;count:number};
/**
 * A searchable list with status chips, sort and export, as drawn (list() in the drawing). Chips filter by state; the search looks in the row text;
 * "By name" sorts the shown rows. Export writes the shown rows to a CSV; Print list calls onPrint.
 */
export function ListCard<T>({rows,rowKey,text,chipOf,columns,t,plain,exportName,onPrint,emptyText,tableLabel}:{rows:T[];rowKey:(r:T)=>string;text:(r:T)=>string;chipOf?:(r:T)=>{key:string;label:string};columns:Col<T>[];
 t:{all:string;search:string;sort:string;asListed:string;byName:string;nothing:string;export:string;printList:string};plain:(r:T)=>string[];exportName:string;onPrint:(columns:string[],rows:string[][])=>void;emptyText?:string;tableLabel:string}){
 const [tab,setTab]=useState("All"),[q,setQ]=useState(""),[sort,setSort]=useState("");
 const kinds:Chip[]=[];
 if(chipOf)for(const r of rows){const c=chipOf(r),f=kinds.find(k=>k.key===c.key);if(f)f.count++;else kinds.push({key:c.key,label:c.label,count:1});}
 let shown=rows.filter(r=>(!chipOf||tab==="All"||chipOf(r).key===tab)&&(!q||text(r).toLowerCase().includes(q.toLowerCase())));
 if(sort==="name")shown=[...shown].sort((a,b)=>text(a).localeCompare(text(b)));
 const sid=useId();
 return <>
  <div className="cx-card">
   {chipOf&&<div className="cx-chips" role="group" aria-label={t.all}>{[{key:"All",label:t.all,count:rows.length},...kinds].map(k=><button key={k.key} type="button" aria-pressed={tab===k.key} onClick={()=>setTab(k.key)}>{k.label}<em>{k.count}</em></button>)}</div>}
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true"/><input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder={t.search} aria-label={t.search}/></label>
    <label className="fsel" htmlFor={sid}>{t.sort}<select id={sid} value={sort} onChange={e=>setSort(e.target.value)}><option value="">{t.asListed}</option><option value="name">{t.byName}</option></select></label>
    <span className="cx-count" role="status">{shown.length} / {rows.length}</span>
   </div>
   {shown.length?<div className="cx-tb"><table className="list-rows" aria-label={tableLabel}>
    <thead><tr>{columns.map((c,i)=><th key={i} scope="col">{c.label}</th>)}</tr></thead>
    <tbody>{shown.map(r=><tr key={rowKey(r)}>{columns.map((c,i)=><td key={i} data-l={c.label}><div>{c.render(r)}</div></td>)}</tr>)}</tbody>
   </table></div>:<Empty>{emptyText??t.nothing}</Empty>}
  </div>
  <div className="listtools">
   <Btn label={t.export} icon="download" onClick={()=>downloadCsv(exportName,[columns.map(c=>c.label),...shown.map(plain)])} disabled={!shown.length}/>
   <Btn label={t.printList} icon="printer" onClick={()=>{const rows=shown.map(plain);/* a last column of buttons has no value to print */onPrint(columns.slice(0,rows[0].length).map(c=>c.label),rows);}} disabled={!shown.length}/>
  </div>
 </>;
}

/** The drawing's form: a bordered card with its title, the fields, an error line and a full-width submit. Fields are labels over controls. */
export function DrawnForm({title,intro,okLabel,onSubmit,error,busy,closeLabel,onClose,children,okIcon="check",disabled}:{title?:string;intro?:string;okLabel:string;onSubmit:()=>void;error?:string;busy?:boolean;closeLabel?:string;onClose?:()=>void;children:ReactNode;okIcon?:string;disabled?:boolean}){
 return <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();onSubmit();}}>
  {title&&<div className="ch"><h2>{title}</h2>{onClose&&<Btn label={closeLabel??""} icon="x" onClick={onClose}/>}</div>}
  {intro&&<p className="fnote">{intro}</p>}
  {children}
  <p role="alert" className={styles.formError}>{error}</p>
  <button type="submit" className="button-primary b wide" disabled={busy||disabled}><Ico name={okIcon}/><span>{okLabel}</span></button>
 </form>;
}
export function FormField({label,required,children,error}:{label:string;required?:boolean;children:ReactNode;error?:string}){
 return <label><span>{label}{required?" *":""}</span>{children}{error&&<small role="alert" className={styles.fieldError}>{error}</small>}</label>;
}
export function CheckBox({label,checked,onChange,disabled}:{label:string;checked:boolean;onChange:(on:boolean)=>void;disabled?:boolean}){
 return <label className={cx("chk",styles.check)}><input type="checkbox" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/> {label}</label>;
}

/** Quotes one cell for a CSV (a leading = + - @ is made harmless, as in the drawing) and downloads it. */
export function downloadCsv(name:string,rows:string[][]){
 const cell=(x:string)=>{let v=String(x??"").replace(/<[^>]+>/g," ").trim();if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
 const blob=new Blob(["\uFEFF"+rows.map(r=>r.map(cell).join(";")).join("\r\n")],{type:"text/csv"});
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
