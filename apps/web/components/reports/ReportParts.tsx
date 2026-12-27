"use client";
/**
 * The shared pieces of a report page, for every dashboard. One page = one ReportDoc (report-model.ts):
 *
 *   const p=useReportPeriod({start:"month"});                       // today, this week, this month, own dates (all:true adds "All dates")
 *   const doc:ReportDoc={title,period:p.words,before:p.beforeWords,file:"theatre",figures,charts,detail};
 *   <ReportBar lang={lang} period={p} doc={doc}>{filters}</ReportBar>  // period, filters, Print (letterhead preview) and Export
 *   <ReportBody lang={lang} doc={doc}/>                              // key figures with the period before, charts, the same numbers in a table, the detail with totals
 *
 * A page whose service only knows fixed periods passes its own choices to ReportChoices. The look follows Styling v3.0 (flat, tokens only) and
 * does not depend on the drawing a page is wrapped in. A figure that was not read shows "—" and is never 0.
 */
import {useId,useMemo,useState,type ReactNode} from "react";
import {BarChart3,CalendarDays,ChartColumn,ChevronDown,CircleCheck,Download,Equal,Printer,Table2,TrendingDown,TrendingUp,TriangleAlert} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {DateInput} from "../ui/DateInput";
import {usePreview} from "../drawn-support/DualPreview";
import {facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {changeWords,periodBefore,rangeWords,reportColumns,reportCsv,reportPaper,reportRange,sumRows,type Breakdown,type Detail,type Figure,type Lang,type Range,type ReportChoice,type ReportDoc,type ReportPreset} from "./report-model";
import css from "./reports.module.css";

const W={
 en:{period:"Period",today:"Today",week:"This week",month:"This month",own:"Own dates",all:"All dates",from:"From",to:"To",badDates:"Choose two dates, the first one not after the second, at most one year apart.",
  print:"Print",export:"Export to spreadsheet",figures:"Key figures",before:"Period before",same:"No change",table:"The same numbers in a table",total:"Total",none:"Nothing in this period.",more:"Show {n} more",others:"Others",
  exported:"The file was saved.",compared:"Compared with {p}."},
 fr:{period:"Période",today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois-ci",own:"Dates choisies",all:"Toutes les dates",from:"Du",to:"Au",badDates:"Choisissez deux dates, la première avant la seconde, à un an d’écart au plus.",
  print:"Imprimer",export:"Exporter vers un tableur",figures:"Chiffres clés",before:"Période précédente",same:"Sans changement",table:"Les mêmes chiffres en tableau",total:"Total",none:"Rien sur cette période.",more:"Afficher {n} de plus",others:"Autres",
  exported:"Le fichier a été enregistré.",compared:"Comparé à : {p}."}} as const;

export type PeriodState={choice:ReportChoice;set:(c:ReportChoice)=>void;range:Range|"all"|null;before:Range|null;/** The period, and the period before, in words. */words:string;beforeWords?:string;today:string;presets:readonly ReportPreset[]};
/** The chosen period in hospital time, and the period before it. */
export function useReportPeriod({start="month",all=false}:{start?:ReportPreset;all?:boolean}={}):PeriodState{
 const [shell]=useShellLanguage(),lang:Lang=shell==="fr"?"fr":"en";
 useFacilityProfile(); // the days change when the hospital time zone is read
 const today=facilityToday();
 const [choice,set]=useState<ReportChoice>({preset:start,from:"",to:""});
 return useMemo(()=>{const range=reportRange(choice,today);
  const before=periodBefore(choice,range);
  return {choice,set,range,before,words:rangeWords(range,lang),beforeWords:before?rangeWords(before,lang):undefined,today,presets:[...(all?["all"] as const:[]),"today","week","month","own"] as ReportPreset[]};},[choice,today,all,lang]);
}

/** A row of period buttons: the shared ones, or the fixed periods a service offers. */
export function ReportChoices<K extends string>({lang,items,value,onChange}:{lang:Lang;items:readonly (readonly [K,string])[];value:K;onChange:(k:K)=>void}){
 return <div className={css.choices} role="group" aria-label={W[lang].period}>{items.map(([k,label])=>
  <button key={k} type="button" className={css.choice} aria-pressed={value===k} onClick={()=>onChange(k)}><CalendarDays aria-hidden="true"/>{label}</button>)}</div>;
}

/** Gives the person a spreadsheet file, dated with the hospital day. */
export function saveCsv(name:string,text:string){
 const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");
 a.href=url;a.download=name+"-"+facilityToday()+".csv";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** Print (letterhead preview first) and Export of one report. off: the report is still being read, or could not be. */
export function ReportActions({lang,doc,off}:{lang:Lang;doc:ReportDoc|null;off?:boolean}){
 const w=W[lang],preview=usePreview(lang),[said,setSaid]=useState("");
 const save=()=>{if(!doc)return;saveCsv(doc.file,"\ufeff"+reportCsv(doc,lang));setSaid(w.exported);};
 return <div className={css.acts}>
  <button type="button" className="button-primary" disabled={off||!doc} aria-haspopup="dialog" onClick={()=>{if(doc)preview.open(reportPaper(doc,lang));}}><Printer aria-hidden="true"/><span>{w.print}</span></button>
  <button type="button" className="button-secondary" disabled={off||!doc} onClick={save}><Download aria-hidden="true"/><span>{w.export}</span></button>
  <span className="visually-hidden" role="status" aria-live="polite">{said}</span>{preview.node}
 </div>;
}

/** The bar of a page whose service only knows fixed periods (for example the last 7 days): its own choices, then Print and Export. */
export function FixedReportBar<K extends string>({lang,items,value,onChange,words,doc,off,children}:{lang:Lang;items:readonly (readonly [K,string])[];value:K;onChange:(k:K)=>void;words:string;doc:ReportDoc|null;off?:boolean;children?:ReactNode}){
 return <div className={css.bar} data-report-bar=""><ReportChoices lang={lang} items={items} value={value} onChange={onChange}/>{children}<ReportActions lang={lang} doc={doc} off={off}/><p className={css.words} role="status">{words}</p></div>;
}
/** The bar above a report: the period, the page's own filters, Print and Export. */
export function ReportBar({lang,period,doc,off,children}:{lang:Lang;period:PeriodState;doc:ReportDoc|null;off?:boolean;children?:ReactNode}){
 const w=W[lang],{choice,set,range,today}=period;
 const pick=(preset:ReportPreset)=>{
  // Own dates start from the days on screen, so a period is changed and not typed from nothing.
  if(preset==="own"&&choice.preset!=="own")set({preset,from:range&&range!=="all"?range.from:today.slice(0,8)+"01",to:range&&range!=="all"?range.to:today});
  else set({...choice,preset});};
 return <div className={css.bar} data-report-bar="">
  <ReportChoices lang={lang} items={period.presets.map(p=>[p,w[p]] as const)} value={choice.preset} onChange={pick}/>
  {choice.preset==="own"&&<>
   <label className={css.field}><span>{w.from}</span><DateInput type="date" value={choice.from} max={choice.to||today} onChange={e=>set({...choice,from:e.target.value})}/></label>
   <label className={css.field}><span>{w.to}</span><DateInput type="date" value={choice.to} min={choice.from||undefined} max={today} onChange={e=>set({...choice,to:e.target.value})}/></label></>}
  {children}
  <ReportActions lang={lang} doc={doc} off={off||!range}/>
  <p className={css.words} role="status">{range?period.words+(period.beforeWords?" · "+w.compared.replace("{p}",period.beforeWords):""):w.badDates}</p>
 </div>;
}
/** One filter of the bar (department, type of examination ...). */
export function ReportFilter({label,value,onChange,options}:{label:string;value:string;onChange:(v:string)=>void;options:readonly (readonly [string,string])[]}){
 return <label className={css.field}><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}>{options.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>;
}

/** The key figures, each with the period before when the service gives it. */
export function ReportFigures({lang,figures}:{lang:Lang;figures:Figure[]}){
 const w=W[lang];
 return <ul className={css.figures} aria-label={w.figures}>{figures.map(f=>{const c=changeWords(f.value,f.before),I=!c||c.n===0?Equal:c.n>0?TrendingUp:TrendingDown;
  return <li key={f.key}><span>{f.label}</span><b>{f.value??"—"}</b>
   {c&&<small><I aria-hidden="true"/>{c.n===0?w.same:c.words}<em>{w.before}{lang==="fr"?" : ":": "}{f.before}</em></small>}{f.note&&<small>{f.note}</small>}</li>;})}</ul>;
}

/** What is said in place of a chart or a table. */
export function ReportNothing({lang,children,problem}:{lang:Lang;children?:ReactNode;problem?:boolean}){
 return <p className={css.nothing} role="status">{problem?<TriangleAlert aria-hidden="true"/>:<CircleCheck aria-hidden="true"/>}<span>{children??W[lang].none}</span></p>;
}

const MOST=8;
/** One chart (bars, or columns for days) with the table of the same numbers under it. Bars show the eight largest; the table has them all. */
export function ReportChart({lang,chart}:{lang:Lang;chart:Breakdown}){
 const w=W[lang],c=reportColumns(lang),id=useId(),{rows}=chart,total=sumRows(rows),max=Math.max(1,...rows.map(r=>r[1]));
 const head=chart.days||rows.length<=MOST?rows:[...rows.slice(0,MOST-1),[w.others,sumRows(rows.slice(MOST-1))] as [string,number]];
 const top=Math.max(max,...head.map(r=>r[1])),num=(n:number)=>String(n)+(chart.unit?" "+chart.unit:"");
 const I=chart.days?ChartColumn:BarChart3;
 return <section className={css.card} aria-labelledby={id}><h2 id={id}><I aria-hidden="true"/>{chart.title}</h2>
  {chart.unread?<ReportNothing lang={lang} problem>{chart.unread}</ReportNothing>:!total?<ReportNothing lang={lang}/>:<>
   {chart.days?<div className={css.cols} aria-hidden="true" data-many={rows.length>14||undefined}>{rows.map(([k,n],i)=><div key={k+i}><em>{n||""}</em><i><b style={{height:n/max*100+"%"}}/></i><span>{k}</span></div>)}</div>
    :<div className={css.bars} aria-hidden="true">{head.map(([k,n],i)=><div key={k+i}><span>{k}</span><i><b style={{width:n/top*100+"%"}}/></i><em>{num(n)}</em></div>)}</div>}
   <details className={css.same}><summary><Table2 aria-hidden="true"/>{w.table}<ChevronDown aria-hidden="true"/></summary>
    <div className={css.scroll}><table><caption className="visually-hidden">{chart.title}</caption><thead><tr><th scope="col">{chart.days?c.period:c.item}</th><th scope="col">{chart.unit??c.number}</th></tr></thead>
     <tbody>{rows.map(([k,n],i)=><tr key={k+i}><th scope="row">{k}</th><td>{n}</td></tr>)}</tbody><tfoot><tr><th scope="row">{w.total}</th><td>{Math.round(total*10)/10}</td></tr></tfoot></table></div></details>
  </>}
  {chart.note&&<p className={css.note}>{chart.note}</p>}
 </section>;
}

const FIRST=20;
/** The detail table, twenty rows at a time, with its total last. */
export function ReportTable({lang,detail}:{lang:Lang;detail:Detail}){
 const w=W[lang],id=useId(),[many,setMany]=useState(FIRST),shown=detail.rows.slice(0,many),left=detail.rows.length-shown.length;
 const right=(i:number)=>detail.numeric?.includes(i)?css.right:undefined;
 return <section className={css.card} aria-labelledby={id}><h2 id={id}><Table2 aria-hidden="true"/>{detail.title}</h2>
  {detail.unread?<ReportNothing lang={lang} problem>{detail.unread}</ReportNothing>:!detail.rows.length?<ReportNothing lang={lang}/>:<>
   <div className={css.scroll}><table className={css.detail}><caption className="visually-hidden">{detail.title}</caption>
    <thead><tr>{detail.head.map((h,i)=><th key={h} scope="col" className={right(i)}>{h}</th>)}</tr></thead>
    <tbody>{shown.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j} data-label={detail.head[j]} className={right(j)}>{v}</td>)}</tr>)}</tbody>
    {detail.total&&<tfoot><tr>{detail.total.map((v,j)=><td key={j} data-label={detail.head[j]} className={right(j)}>{v}</td>)}</tr></tfoot>}</table></div>
   {left>0&&<button type="button" className="button-secondary" onClick={()=>setMany(n=>n+FIRST)}><ChevronDown aria-hidden="true"/><span>{w.more.replace("{n}",String(Math.min(left,FIRST)))}</span></button>}</>}
  {detail.note&&<p className={css.note}>{detail.note}</p>}
 </section>;
}

/** The whole report on screen, from the same ReportDoc that is printed and exported. */
export function ReportBody({lang,doc}:{lang:Lang;doc:ReportDoc}){
 return <div className={css.body}><ReportFigures lang={lang} figures={doc.figures}/>
  {doc.charts.length>0&&<div className={css.charts}>{doc.charts.map(c=><ReportChart key={c.key} lang={lang} chart={c}/>)}</div>}
  {doc.detail&&<ReportTable key={doc.detail.title+doc.period} lang={lang} detail={doc.detail}/>}
  {doc.notes?.map(n=><p key={n} className={css.note}>{n}</p>)}</div>;
}
