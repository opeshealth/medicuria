"use client";
/** Small pieces of the drawn HR screens that the Dw kit does not have: drawn buttons, the "Not connected" line, tiles, KPI cards, timeline, bars. */
import Link from "next/link";
import {Printer,Wrench,type LucideIcon} from "lucide-react";
import type {ReactNode} from "react";
import type {Collection,Tone} from "../../../lib/hr/people/catalogue";
import {TONE_CLASS,pick} from "../../../lib/hr/people/model";
import {DwPill} from "../dw/Dw";
import {icon as iconOf} from "./icons";
import {usePeople} from "./Frame";

export function Btn({label,icon:Icon,onClick,kind="s",disabled,title,href}:{label:string;icon?:LucideIcon;onClick?:()=>void;kind?:"p"|"s";disabled?:boolean;title?:string;href?:string}){
 const cls=(kind==="p"?"button-primary":"button-secondary")+" b";
 const inner=<>{Icon&&<Icon aria-hidden="true"/>}<span>{label}</span></>;
 if(href&&!disabled)return <Link className={cls} href={href}>{inner}</Link>;
 return <button type="button" className={cls} onClick={onClick} disabled={disabled} title={disabled?title:undefined}>{inner}</button>;
}
export const Pill=({tone,children}:{tone:Tone;children:ReactNode})=><DwPill tone={TONE_CLASS[tone]}>{children}</DwPill>;

export type PaperTable={title?:string;cols:string[];rows:ReactNode[][]};
/** The "Print" button of a card that shows a table: the same rows on the list paper of the one print engine. Cells are plain words. */
export function PrintTable({name,no,tables,note,label}:{name:string;/** The line under the name: department, day or week. */no:string;tables:PaperTable[];note?:string;label?:string}){
 const {t,openPreview}=usePeople();const full=tables.filter(x=>x.rows.length);
 return <Btn label={label??t("Print list","Imprimer la liste")} icon={Printer} disabled={!full.length} title={t("Nothing to print","Rien à imprimer")} onClick={()=>openPreview({name,no,title:name,body:
  <>{full.map((x,n)=><section key={n}>{x.title&&<h3>{x.title}</h3>}<table><thead><tr>{x.cols.map((c,i)=><th key={i}>{c}</th>)}</tr></thead><tbody>{x.rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></section>)}
   {note&&<p>{note}</p>}</>})}/>;
}

/** One line where a list or a Save would be: what is not connected and why. Never replaced by made-up data. */
export function NotConnected({c,reason,what}:{c?:Collection;reason?:string;what?:string}){
 const {t,lang}=usePeople();
 const why=reason??(c?.gap?pick(c.gap,lang):t("This page is not ready yet.","Cette page n’est pas encore prête."));
 const state=c?.built==="part"?t("Partly built","En partie construit"):t("To be built","À construire");
 return <div className="tbb" role="status"><Wrench aria-hidden="true"/><b>{t("Not connected","Non connecté")}{c?" · "+state:""}</b>
  <span>{what?what+" ":""}{why}</span></div>;
}

export function Tile({icon,title,sub,onClick,href}:{icon:string;title:string;sub:string;onClick?:()=>void;href?:string}){
 const Icon=iconOf(icon);
 const inner=<><Icon aria-hidden="true"/><b>{title}</b><small>{sub}</small></>;
 return href?<Link className="tile" href={href}>{inner}</Link>:<button type="button" className="tile" onClick={onClick}>{inner}</button>;
}
export function Kpi({icon,label,value,sub,tone,href}:{icon:string;label:string;value:ReactNode;sub?:string;tone?:"ok"|"warn"|"urg";href?:string}){
 const Icon=iconOf(icon);
 const inner=<><span><Icon aria-hidden="true"/></span><div><small>{label}</small><b>{value}</b>{sub&&<small>{sub}</small>}</div></>;
 return href?<Link className={`cx-kpi ${tone??""}`} href={href}>{inner}</Link>:<div className={`cx-kpi ${tone??""}`}>{inner}</div>;
}
export const Kpis=({children}:{children:ReactNode})=><div className="cx-kpis">{children}</div>;
export const Timeline=({items}:{items:{title:string;sub?:string;note?:string}[]})=><ul className="tl">{items.map((x,i)=><li key={i}><b>{x.title}</b>{x.sub&&<small>{x.sub}</small>}{x.note&&<span>{x.note}</span>}</li>)}</ul>;
export function Bars({rows,show=String}:{rows:[string,number][];show?:(n:number)=>string}){
 const max=Math.max(1,...rows.map(r=>r[1]));
 return <div className="bars">{rows.map(([l,v])=><div key={l}><span>{l}</span><i><em style={{width:`${100*v/max}%`}}/></i><b>{show(v)}</b></div>)}</div>;
}
export const Row=({children}:{children:ReactNode})=><div className="cx-row">{children}</div>;
export const Crumb=({children}:{children:ReactNode})=><p className="crumb">{children}</p>;
export function Two({a,b}:{a:ReactNode;b:ReactNode}){return <div className="grid2"><div>{a}</div><div>{b}</div></div>;}
