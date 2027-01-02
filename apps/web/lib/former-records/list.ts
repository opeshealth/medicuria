/** Former system records: what the pages of a list are asked for and how their values are shown. Pure, so it is unit tested. */
export type FormerColumn={key:string;en:string;fr:string;type:"text"|"id"|"number"|"date";/** Shown and printed first. */main?:boolean;/** French words of the few fixed values. */words?:Record<string,string>};
export type FormerSet={key:string;group:"STOCK"|"MONEY"|"GENERAL";nameEn:string;nameFr:string;noteEn:string|null;noteFr:string|null;columns:FormerColumn[];rowCount:number;dateFrom:string|null;dateTo:string|null;sourceFile:string;loadedBy:string;loadedAt:string};
export type FormerValue=string|number|null;
export type FormerRow={no:number;date:string|null;values:FormerValue[]};
export type FormerPage={key:string;total:number;page:number;size:number;rows:FormerRow[]};
export type FormerAsk={q:string;from:string;to:string;sort:string;dir:"asc"|"desc"};
type Lang="en"|"fr";

export const SETS_PATH="/api/operations/proxy/former-records/sets";
export const PAGE_SIZE=50;
/** Rows of one call when a whole list is read for paper or a file: the most the service gives. */
export const BATCH_SIZE=1000;
/** The most rows on one paper, some forty sheets, where the browser's own print stops being usable. Of a longer list the first rows are printed and the paper says how many of how many. */
export const PRINT_ROWS=2000;

export function rowsPath(key:string,ask:FormerAsk,page:number,size:number,purpose:"VIEW"|"PRINT"|"EXPORT"):string{
 const p=new URLSearchParams();
 for(const [k,v] of [["q",ask.q.trim()],["from",ask.from],["to",ask.to],["sort",ask.sort]] as const)if(v)p.set(k,v);
 p.set("dir",ask.dir);p.set("page",String(page));p.set("size",String(size));p.set("purpose",purpose);
 return SETS_PATH+"/"+key+"/rows?"+p;
}
export const setName=(s:FormerSet,lang:Lang)=>lang==="fr"?s.nameFr:s.nameEn;
export const setNote=(s:FormerSet,lang:Lang)=>(lang==="fr"?s.noteFr:s.noteEn)??"";
/** The positions of the columns to show: the main ones, or all. */
export function columnsShown(s:FormerSet,all:boolean):number[]{
 const every=s.columns.map((_,i)=>i),main=every.filter(i=>s.columns[i].main);
 return all||!main.length?every:main;
}
const DAY=/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2})?)?$/;
/** A value as the reader sees it. `day` writes a date the hospital's way; the time is the former system's own clock and is never moved to another zone.
 *  In a file a number stays a plain number and a number of a record stays as it was written. */
export function shown(value:FormerValue,column:FormerColumn,lang:Lang,file:boolean,day:(d:string)=>string):string{
 if(value===null||value===undefined||value==="")return "";
 if(typeof value==="number")return column.type==="number"&&!file?value.toLocaleString(lang==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:6}):String(value);
 if(column.type==="date"){const m=DAY.exec(value);return m?day(m[1])+(m[2]&&m[2]!=="00:00"?" "+m[2]:""):value;}
 return lang==="fr"?column.words?.[value]??value:value;
}
export function tableOf(s:FormerSet,rows:FormerRow[],o:{all:boolean;lang:Lang;file:boolean;day:(d:string)=>string}):{head:string[];rows:string[][]}{
 const at=columnsShown(s,o.all);
 return {head:at.map(i=>s.columns[i][o.lang]),rows:rows.map(r=>at.map(i=>shown(r.values[i]??null,s.columns[i],o.lang,o.file,o.day)))};
}
/** Discounts and differences: their minus is no debt, so it stays black. */
const NO_DEBT=/discount|difference|variance|remise|rabais|ristourne|différence|écart/i;
/** The headings for paper: a column of amounts or balances says so, and the print engine writes its values below zero in red. */
export const paperColumns=(s:FormerSet,all:boolean,lang:Lang):{label:string;money:boolean}[]=>
 columnsShown(s,all).map(i=>{const c=s.columns[i];return {label:c[lang],money:c.type==="number"&&!NO_DEBT.test(c.en+" "+c.fr)};});
/** Every row that was found, or the first `limit` of them, call after call. Half a list is never returned as if it were whole: a failed or short read throws. */
export async function readAll(read:(page:number)=>Promise<FormerPage>,onRead:(rows:number,total:number)=>void=()=>undefined,limit=Infinity):Promise<FormerRow[]>{
 const out:FormerRow[]=[];
 for(let page=0;;page++){
  const x=await read(page);out.push(...x.rows);const wanted=Math.min(x.total,limit);onRead(Math.min(out.length,wanted),wanted);
  if(out.length>=wanted)return out.slice(0,wanted);
  if(!x.rows.length)throw new Error("short_read");
 }
}
