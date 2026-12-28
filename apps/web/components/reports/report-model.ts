/**
 * The figures of a report page, as pure functions (tests/report_pages_care.test.mjs). A page reads its lists from the service that keeps them,
 * chooses a period, and describes the report once as a ReportDoc; the screen, the printed sheet and the spreadsheet file all come from it, so
 * they can never show different numbers. Nothing is decided here: rows are counted, never judged. Days are the hospital's own, "YYYY-MM-DD".
 */
import type {PrintDoc} from "../print/print-doc.ts";
import {docFromReport} from "../print/print-adapters.ts";
import {addDays,daysIn,isDay,monthOf,presetRange,rangeError,weekStart,type Range} from "../statistics/periods.ts";
export type {Range};
export type Lang="en"|"fr";
/** "all" is offered only where the list itself is the report (a register); own = the two dates. */
export type ReportPreset="today"|"week"|"month"|"own"|"all";
export type ReportChoice={preset:ReportPreset;from:string;to:string};

/** The days a choice covers: "all" for every date, null while the two dates cannot be used. Week starts on Monday, month on the 1st; both end today. */
export function reportRange(c:ReportChoice,today:string):Range|"all"|null{
 if(c.preset==="all")return "all";
 if(c.preset==="own"){const r={from:c.from,to:c.to};return rangeError(r)?null:r;}
 return presetRange(c.preset==="today"?"today":c.preset==="week"?"thisWeek":"thisMonth",today);
}
/**
 * The period before, for a fair comparison: yesterday; the same days of last week; the same days of last month (1 to 27 against 1 to 27, never
 * past the end of a shorter month); for own dates as many days, just before.
 */
export function periodBefore(c:ReportChoice,range:Range|"all"|null):Range|null{
 if(!range||range==="all")return null;
 if(c.preset==="week")return {from:addDays(range.from,-7),to:addDays(range.to,-7)};
 if(c.preset==="month"){const last=monthOf(range.from,-1),to=addDays(last.from,daysIn(range)-1);return {from:last.from,to:to>last.to?last.to:to};}
 const n=daysIn(range);
 return {from:addDays(range.from,-n),to:addDays(range.from,-1)};
}
/** Whether a hospital day is in the period. A row without a day is only in "all". */
export const inPeriod=(day:string|null|undefined,range:Range|"all"|null)=>range==="all"?true:!!range&&!!day&&day>=range.from&&day<=range.to;

/** Rows counted by a word, the largest first (same count: alphabetical). */
export function countRows<R>(rows:readonly R[],key:(r:R)=>string):[string,number][]{
 const m=new Map<string,number>();for(const r of rows){const k=key(r);m.set(k,(m.get(k)??0)+1);}
 return [...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
}
/**
 * Counts by day over the whole period, a day with nothing as 0. More than 31 days are counted by week, more than 26 weeks by month, so the columns stay
 * readable. "all" runs from the first day found to the last. `by` says what one row is.
 */
export function countDays(days:readonly (string|null|undefined)[],range:Range|"all"|null):{by:"day"|"week"|"month";rows:{day:string;n:number}[]}{
 const known=days.filter(isDay).sort();
 const r=range==="all"?known.length?{from:known[0],to:known[known.length-1]}:null:range;
 if(!r)return {by:"day",rows:[]};
 const n=daysIn(r),by=n<=31?"day":n<=182?"week":"month";
 const slot=(d:string)=>by==="day"?d:by==="week"?weekStart(d):d.slice(0,8)+"01";
 const m=new Map<string,number>();
 for(let d=slot(r.from);d<=r.to&&m.size<240;d=by==="day"?addDays(d,1):by==="week"?addDays(d,7):monthOf(d,1).from)m.set(d,0);
 for(const d of known)if(d>=r.from&&d<=r.to){const k=slot(d);if(m.has(k))m.set(k,m.get(k)!+1);}
 return {by,rows:[...m].map(([day,v])=>({day,n:v}))};
}
const utc=(day:string)=>new Date(day+"T12:00:00Z");
/** A day in words: "27 Dec 2026". */
export const dayWord=(day:string,lang:Lang,o:Intl.DateTimeFormatOptions={day:"numeric",month:"short",year:"numeric"})=>
 isDay(day)?new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{...o,timeZone:"UTC"}).format(utc(day)):"—";
export function rangeWords(range:Range|"all"|null,lang:Lang):string{
 return range==="all"?(lang==="fr"?"Toutes les dates":"All dates"):!range?"—":range.from===range.to?dayWord(range.from,lang):dayWord(range.from,lang)+" – "+dayWord(range.to,lang);
}
/** The label under one column of countDays. */
export const columnWord=(day:string,by:"day"|"week"|"month",lang:Lang)=>dayWord(day,lang,by==="month"?{month:"short",year:"2-digit"}:{day:"numeric",month:"short"});

/** One key figure. value null: it was not read. before: the same figure for the period before, null or absent when the service does not give it. */
export type Figure={key:string;label:string;value:number|string|null;before?:number|null;note?:string};
/** The counts of one chart; the table of the same numbers is made from it. days: columns in time order (never sorted again). */
export type Breakdown={key:string;title:string;rows:[string,number][];days?:boolean;unit?:string;note?:string;/** Why the chart cannot be shown, in plain words. */unread?:string};
export type Detail={title:string;head:string[];rows:string[][];total?:string[];/** Columns written to the right. */numeric?:number[];note?:string;unread?:string};
export type ReportDoc={title:string;period:string;/** What the reader narrowed the report to, in words; printed under the title. */filters?:string[];before?:string;file:string;figures:Figure[];charts:Breakdown[];detail?:Detail;notes?:string[]};

/** The change from the period before: "+3 (25 %)". The share is left out when the period before had none. */
export function changeWords(value:Figure["value"],before:Figure["before"]):{n:number;words:string}|null{
 if(typeof value!=="number"||typeof before!=="number")return null;
 const n=Math.round((value-before)*10)/10;
 return {n,words:(n>0?"+":n<0?"−":"")+Math.abs(n)+(before>0&&n!==0?" ("+Math.abs(Math.round(n/before*100))+" %)":"")};
}
const COLUMNS={en:{item:"Item",number:"Number",figure:"Figure",value:"Value",before:"Period before",period:"Period",total:"Total"},fr:{item:"Élément",number:"Nombre",figure:"Indicateur",value:"Valeur",before:"Période précédente",period:"Période",total:"Total"}} as const;
export const reportColumns=(lang:Lang)=>COLUMNS[lang];
export const sumRows=(rows:readonly [string,number][])=>rows.reduce((n,r)=>n+r[1],0);

/** The total line of a detail table: the word, then the sum of the columns that hold numbers; every other column stays empty. */
export const totalRow=(rows:readonly (readonly string[])[],columns:readonly number[],lang:Lang,width=rows[0]?.length??0):string[]=>
 Array.from({length:width},(_,i)=>i===0?COLUMNS[lang].total:columns.includes(i)?String(rows.reduce((n,r)=>n+(Number(r[i])||0),0)):"");

/** One cell of a spreadsheet file: quoted, and one that starts like a formula is kept as text. A plain number, negative too, stays a number. */
export const csvCell=(v:string|number)=>{const s=String(v);return '"'+(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+([.,]\d+)?$/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';};
/** The spreadsheet file: the figures, each chart's numbers, then the detail with its total. A cell that starts like a formula is kept as text. */
export function reportCsv(doc:ReportDoc,lang:Lang):string{
 const c=COLUMNS[lang];
 const compared=doc.figures.some(f=>typeof f.before==="number");
 const lines:string[][]=[[doc.title],[c.period,doc.period],[],[c.figure,c.value,...(compared?[c.before]:[])],
  ...doc.figures.map(f=>[f.label,String(f.value??"—"),...(compared?[f.before==null?"—":String(f.before)]:[])])];
 for(const b of doc.charts)lines.push([],[b.title,b.unit??c.number],...(b.unread?[[b.unread]]:b.rows.map(([k,n])=>[k,String(n)])));
 if(doc.detail)lines.push([],[doc.detail.title],doc.detail.head,...(doc.detail.unread?[[doc.detail.unread]]:doc.detail.rows),...(doc.detail.total?[doc.detail.total]:[]));
 for(const n of doc.notes??[])lines.push([],[n]);
 return lines.map(r=>r.map(csvCell).join(";")).join("\r\n");
}
/**
 * The printed report: the period and what it was narrowed to, the key figures with the period before, each chart with the table of its own numbers, then the
 * detail, which may run over many pages. A chart or a list that could not be read says so.
 */
export function reportPaper(doc:ReportDoc,lang:Lang):PrintDoc{
 const c=COLUMNS[lang],d=doc.detail;
 const {sections,...paper}=docFromReport({title:doc.title,period:doc.period,filters:doc.filters,
  figures:doc.figures.map(f=>({label:f.label,value:f.value,note:[typeof f.before==="number"?c.before+": "+f.before:"",f.note??""].filter(Boolean).join(" · ")||null})),
  charts:doc.charts.filter(b=>!b.unread&&b.rows.length).map(b=>({title:b.title,kind:b.days&&b.rows.length>10?"line" as const:"bars" as const,columns:[c.item,b.unit??c.number],points:b.rows.map(([label,value])=>({label,value}))})),
  record:{kind:"REGISTER_PRINT",title:doc.title},more:{file:doc.file,...(doc.before?{meta:[[c.before,doc.before]]}:{})}});
 for(const b of doc.charts)if(b.unread)sections.push({type:"text",title:b.title,text:b.unread});else if(b.note&&b.rows.length)sections.push({type:"text",text:b.title+": "+b.note});
 if(d)sections.push(d.unread?{type:"text",title:d.title,text:d.unread}:{type:"table",title:d.title,columns:d.head.map((label,i)=>d.numeric?.includes(i)?{label,align:"right" as const}:label),rows:d.rows,totals:d.total&&d.rows.length?[d.total]:undefined,note:d.note});
 if(doc.notes?.length)sections.push({type:"notes",items:doc.notes});
 return {...paper,sections};
}
