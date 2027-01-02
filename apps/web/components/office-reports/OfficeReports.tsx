"use client";
/**
 * The parts every office report shares: the period in hospital time, key figures beside the period before, a table with its total line, and
 * Print (hospital letterhead) and Export of the same table. The page around them gives the drawn classes (cx-card, cx-kpis, cx-tb).
 */
import {useState,type ReactNode} from "react";
import {Download,ListChecks,Printer,Rows3,TriangleAlert,type LucideIcon} from "lucide-react";
import {DateInput} from "../ui/DateInput";
import {printDocument} from "../print/PrintPreview";
import {docFromReport,type ReportChart} from "../print/print-adapters";
import {facilityDayOf,facilityToday,showDate,useFacilityProfile} from "../../lib/facility-profile";
import {change,csvText,mayBeCut,rangeOf,registerLine,type OfficePreset,type PeriodChoice,type RegisterRead} from "../../lib/office-reports/figures";
import type {Range} from "../statistics/periods";
import {saveCsv} from "../reports/ReportParts";
import {inPeriod} from "../reports/report-model";
import {OW,type Lang} from "./words";
import css from "./office-reports.module.css";

export type {Lang};
const dayName=(d:string,lang:Lang)=>showDate(d+"T12:00:00Z",lang);
/** A period in words, for a heading, a print and an export. */
export const periodWords=(r:Range|null,lang:Lang)=>!r?OW[lang].allDates:r.from===r.to?dayName(r.from,lang):dayName(r.from,lang)+" – "+dayName(r.to,lang);

/** The chosen period. first: how the page opens. */
export function useOfficePeriod(first:OfficePreset){
 const today=facilityToday(useFacilityProfile().timeZone??null);
 const [choice,setChoice]=useState<PeriodChoice>({preset:first,from:"",to:""});
 return {today,choice,setChoice,range:rangeOf(choice,today)};
}
export type OfficePeriod=ReturnType<typeof useOfficePeriod>;

export function PeriodBar({period,lang,all,note}:{period:OfficePeriod;lang:Lang;/** The page can also show every date. */all?:boolean;note?:string}){
 const w=OW[lang],{choice,setChoice,range,today}=period;
 const items:OfficePreset[]=[...(all?["all" as const]:[]),"today","week","month","custom"];
 const pick=(k:OfficePreset)=>setChoice(c=>k==="custom"?{preset:k,from:c.from||range?.from||today,to:c.to||range?.to||today}:{...c,preset:k});
 return <div className="cx-card"><fieldset className={css.bar}><legend>{w.period}</legend>
  {items.map(k=><button key={k} type="button" aria-pressed={choice.preset===k} onClick={()=>pick(k)}>{w[k]}</button>)}
  {choice.preset==="custom"&&<><label className={css.date}>{w.from}<DateInput type="date" max={today} value={choice.from} onChange={e=>{const v=e.target.value;setChoice(c=>({...c,from:v}));}}/></label>
   <label className={css.date}>{w.to}<DateInput type="date" max={today} value={choice.to} onChange={e=>{const v=e.target.value;setChoice(c=>({...c,to:v}));}}/></label></>}
 </fieldset>
 {choice.preset==="custom"&&!range?<p className={css.bad} role="alert">{w.badDates}</p>:<p className={css.zone} role="status">{periodWords(range,lang)} · {w.zone}{note?" · "+note:""}</p>}</div>;
}

export type Figure={icon:LucideIcon;label:string;value:string;/** The figure and the one before it; left out when they cannot be compared. */now?:number;was?:number|null;show?:(n:number)=>string;sub?:string;tone?:"ok"|"warn"|"urg"};
export function Figures({items,lang}:{items:Figure[];lang:Lang}){
 return <div className="cx-kpis">{items.map(k=>{
  const c=k.now===undefined?null:change(k.now,k.was),I=k.icon;
  const move=c?OW[lang].before(k.show?k.show(c.was):String(c.was))+(c.pct===null?"":" ("+(c.pct>0?"+":"")+c.pct+"\u00a0%)"):null;
  return <div key={k.label} className={"cx-kpi"+(k.tone?" "+k.tone:"")}><span><I aria-hidden="true"/></span><div className={css.kpi}><small>{k.label}</small><b>{k.value}</b>{(move||k.sub)&&<small>{move??k.sub}</small>}</div></div>;})}</div>;
}

/** The key figures of a page, as they open its printed report: with the period before, as on the page. One that could not be read is left out. */
export const paperFigures=(items:Figure[],lang:Lang):NonNullable<Sheet["figures"]>=>items.filter(k=>k.value!=="…"&&k.value!=="—").map(k=>{
 const c=k.now===undefined?null:change(k.now,k.was),note=c?OW[lang].before(k.show?k.show(c.was):String(c.was)):k.sub;
 return {label:k.label,value:k.value,...(note?{note}:{})};});
export type Sheet={title:string;cols:string[];rows:string[][];/** The last line, only from complete rows. */total?:string[];/** The same lines for a spreadsheet, amounts as plain numbers. */plain?:(string|number)[][];
 /** On paper the report opens with these figures and ends with these sentences, as on the page. */figures?:{label:string;value:string;note?:string}[];/** Under the table. */charts?:ReportChart[];notes?:string[]};
export const cell=(v:string|number|null|undefined)=>v===null||v===undefined||String(v).trim()===""?"—":String(v);
export function saveSheet(s:Sheet,period:string){
 saveCsv(s.title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""),csvText([[s.title],[period],s.cols,...(s.plain??[...s.rows,...(s.total?[s.total]:[])])]));
}
/** Print and Export of one table. The paper carries the hospital's letterhead. */
export function SheetActions({sheet,period,lang}:{sheet:Sheet;period:string;lang:Lang}){
 const w=OW[lang],none=!sheet.rows.length;
 const print=()=>printDocument({...docFromReport({title:sheet.title,period,figures:sheet.figures,tables:[{columns:sheet.cols.map(cell),rows:sheet.rows.map(r=>r.map(cell)),totals:sheet.total?[sheet.total]:undefined}],
  charts:sheet.charts,notes:sheet.notes,record:{kind:"REGISTER_PRINT",title:sheet.title}}),kind:"list"},lang);
 return <span className={css.acts}>
  <button type="button" className="button-secondary b" disabled={none} onClick={print} aria-haspopup="dialog"><Printer aria-hidden="true"/><span>{w.print}</span></button>
  <button type="button" className="button-secondary b" disabled={none} onClick={()=>saveSheet(sheet,period)}><Download aria-hidden="true"/><span>{w.exportIt}</span></button></span>;
}
export function SheetTable({sheet}:{sheet:Sheet}){
 return <div className={"cx-tb "+css.table}><table className="list-rows" aria-label={sheet.title}><thead><tr>{sheet.cols.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
  <tbody>{sheet.rows.map((r,i)=><tr key={i}>{r.map((x,j)=><td key={j} data-l={sheet.cols[j]}><div>{j?cell(x):<b>{cell(x)}</b>}</div></td>)}</tr>)}
   {sheet.total&&sheet.rows.length>0&&<tr className={css.total}>{sheet.total.map((x,j)=><td key={j} data-l={sheet.cols[j]}><div>{x}</div></td>)}</tr>}</tbody></table></div>;
}
/** A table card: heading, Print and Export, the lines, the total, or why there is nothing. */
export function SheetCard({sheet,period,lang,children,empty,bare}:{sheet:Sheet;period:string;lang:Lang;children?:ReactNode;empty?:string;/** The page head already prints and exports these figures. */bare?:boolean}){
 return <section className="cx-card" aria-label={sheet.title}><div className={"ch "+css.head}><h2>{sheet.title}</h2>{!bare&&<SheetActions sheet={sheet} period={period} lang={lang}/>}</div>
  {sheet.rows.length?<SheetTable sheet={sheet}/>:<p role="status">{empty??OW[lang].nothing}</p>}{children}</section>;
}

/** What a register page gives: its rows by state, each with the moment the record carries. */
export type RegisterSource={id:string;name:string;phase:string|undefined;rows:{state:string;at?:string|null}[];/** What the service says; left out when it does not say. */cut?:boolean};
/** The hospital day of a moment; a plain day stays that day. */
const dayOf=(at:string|null|undefined)=>!at?null:/^\d{4}-\d{2}-\d{2}$/.test(at)?at:Number.isNaN(new Date(at).getTime())?null:facilityDayOf(at)??at.slice(0,10);
/** True when a row belongs to the period; every row does when no period is chosen. */
export const rowInPeriod=(at:string|null|undefined,r:Range|null)=>!r||inPeriod(dayOf(at),r);

/** Period and key figures above the drawn cards, and the same numbers in one table under them, for the pages that report on registers. */
export function RegisterReport({period,sources,lang,shared,children}:{period:OfficePeriod;sources:RegisterSource[];lang:Lang;/** The lists show the same records at different steps (a claim, a trip): no sum of the lists is given. */shared?:boolean;children:ReactNode}){
 const w=OW[lang],{range}=period;
 const reads:RegisterRead[]=sources.map(s=>({id:s.id,name:s.name,phase:s.phase==="ready"?"ready":!s.phase||s.phase==="loading"?"loading":"other",rows:s.rows.map(x=>({state:x.state,day:dayOf(x.at)})),cut:s.cut??mayBeCut(s.rows.length)}));
 const ready=reads.filter(r=>r.phase==="ready"),lines=ready.map(r=>registerLine(r,range)),cut=lines.some(l=>l.cut),undated=lines.reduce((n,l)=>n+l.undated,0);
 const wait=reads.some(r=>r.phase==="loading"),missing=reads.filter(r=>r.phase==="other").length;
 const count=(l:{now:number;cut:boolean})=>l.cut?w.atLeast(l.now):String(l.now);
 const now=lines.reduce((n,l)=>n+l.now,0),was=range&&!cut?lines.reduce((n,l)=>n+(l.was??0),0):null,top=[...lines].sort((a,b)=>b.now-a.now)[0];
 const sheet:Sheet={title:w.summary,cols:[w.register,w.inPeriod,...(range?[w.wasBefore]:[]),w.states],
  rows:lines.map(l=>[l.name,count(l),...(range?[l.was===null?"—":String(l.was)]:[]),l.states.map(([k,v])=>k+": "+v).join(" · ")||"—"]),
  total:shared?undefined:[w.total,cut?w.atLeast(now):String(now),...(range?[was===null?"—":String(was)]:[]),""]};
 const bad=period.choice.preset==="custom"&&!range;
 const figures:Figure[]=[...(shared?[]:[{icon:Rows3,label:w.records,value:wait?"…":ready.length?cut?w.atLeast(now):String(now):"—",now:wait||was===null?undefined:now,was,sub:range?undefined:w.allDates}]),
   {icon:ListChecks,label:w.largest,value:wait?"…":top?.now?count(top):"—",sub:top?.now?top.name:undefined},
   ...(missing?[{icon:TriangleAlert,label:w.notRead,value:String(missing),tone:"warn" as const}]:[])];
 sheet.figures=paperFigures(figures,lang);
 // What the page says under the table is said on the paper too.
 sheet.notes=[...(shared&&lines.length?[w.shared]:[]),...(cut?[w.cut]:[]),...(undated>0?[w.undated(undated)]:[]),...(range?[w.dated]:[])];
 return <>
  <PeriodBar period={period} lang={lang} all/>
  {!bad&&<Figures lang={lang} items={figures}/>}
  {!bad&&children}
  {!bad&&(wait?<p role="status">{w.loading}</p>:<SheetCard sheet={sheet} period={periodWords(range,lang)} lang={lang} empty={missing?w.failed:undefined}>
   {shared&&lines.length>0&&<p className="fnote">{w.shared}</p>}{cut&&<p className="fnote">{w.cut}</p>}{undated>0&&<p className="fnote">{w.undated(undated)}</p>}{range&&<p className="fnote">{w.dated}</p>}</SheetCard>)}
 </>;
}
