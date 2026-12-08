// Handing a file to the user. Every printout and every saved file is written to the audit trail first (recordOutput);
// when that is refused nothing is printed and nothing is saved.
import {recordOutput} from "../../lib/statistics/reports";
import type {OutputKind} from "../../lib/statistics/reports";
import type {Failure} from "../../lib/statistics/client";
import {statCsv} from "../../lib/statistics/csv.mjs";
import {xlsxBytes} from "../../lib/statistics/xlsx.mjs";
import {digest,reasonLabel,tableCells} from "../../lib/statistics/table.mjs";
import type {FlatRow} from "../../lib/statistics/types";
import {has,tr} from "./i18n";

/** What is being printed or saved: figures of one endpoint area for a period, or a stored report. Counts only, never the figures. */
export type OutputSubject=
 {subject:"STAT_AREA";area:string;periodStart:string;periodEnd:string;rows:number}|
 {subject:"STAT_REPORT";reportId:string;rows:number};
export type Recorded={ok:true}|{ok:false;failure:Failure|null};

/** Records one output per subject, in order. Stops at the first refusal. Nothing to record is a refusal too: an empty document is not handed over. */
export async function recordAll(kind:OutputKind,subjects:OutputSubject[]):Promise<Recorded>{
 if(subjects.length===0)return {ok:false,failure:null};
 for(const s of subjects){
  try{
   const r=await recordOutput({kind,...s});
   if(!r.ok)return {ok:false,failure:r};
  }catch{return {ok:false,failure:null};}
 }
 return {ok:true};
}
/** One subject per endpoint area and period found in the rows. */
export function areaSubjects(rows:FlatRow[]):OutputSubject[]{
 const out=new Map<string,OutputSubject>();
 for(const r of rows){
  const key=r.area+"|"+r.periodStart+"|"+r.periodEnd;
  const hit=out.get(key);
  if(hit)hit.rows+=1;else out.set(key,{subject:"STAT_AREA",area:r.area,periodStart:r.periodStart,periodEnd:r.periodEnd,rows:1});
 }
 return [...out.values()];
}
export function shortDigest(rows:FlatRow[]):string{return digest(rows).slice(0,12);}
/** medicuria-<name>-<from>_<to>.<ext>, with nothing in the name a file system refuses. */
export function fileName(name:string,from:string,to:string,ext:"csv"|"xlsx"):string{
 const safe=(s:string)=>String(s).toLowerCase().replace(/[^a-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"");
 return "medicuria-"+(safe(name)||"statistics")+"-"+safe(from)+"_"+safe(to)+"."+ext;
}

export type FileMeta={title:string;facility:string;period:string;cutoff:string;generated:string;status?:string};
export type BookWords={figures:string;notCaptured:string;about:string;indicator:string;area:string;reason:string;facility:string;period:string;cutoff:string;
 digest:string;reference:string;generated:string;title:string;status:string};

/** The language the words of a file were written in, for a caller that did not name it: French when they are the French words of the dictionary. */
function wordsLang(words:BookWords):string{return words.figures===tr("fr","book.figures")&&words.figures!==tr("en","book.figures")?"fr":"en";}
/**
 * The CSV of the rows: the same cells as the screen table, with the facility, the period, the digest and the cut-off above them.
 * The status and the note of every row are the words of the screen and the printout in `lang` (the language of `words` when it is not given), never a code.
 */
export function csvText(rows:FlatRow[],meta:FileMeta,words:BookWords,lang?:string):string{
 return statCsv(rows,{lang:lang??wordsLang(words),title:meta.title,facility:meta.facility,period:meta.period,generated:words.generated+": "+meta.generated,digest:digest(rows),
  notes:[words.cutoff+": "+meta.cutoff,words.reference+": "+shortDigest(rows),...(meta.status?[words.status+": "+meta.status]:[])]});
}
/** The workbook of the rows: the figures (the same cells as the CSV, in the same words), the indicators that are not captured with their reason, and what the file is. */
export function workbook(rows:FlatRow[],meta:FileMeta,words:BookWords,lang:string):Uint8Array{
 const table=tableCells(rows,lang);
 const absent=rows.filter(r=>r.status==="NOT_CAPTURED");
 const area=(key:string)=>{const k="area."+key;return has(k)?tr(lang,k):key;};
 return xlsxBytes({meta:{title:meta.title},sheets:[
  {name:words.figures,header:true,rows:[table.columns,...table.rows]},
  {name:words.notCaptured,header:true,rows:[[words.area,words.indicator,words.reason],...absent.map(r=>[area(r.area),r.indicator,reasonLabel(r.note,lang)])]},
  {name:words.about,rows:[[words.title,meta.title],[words.facility,meta.facility],[words.period,meta.period],[words.cutoff,meta.cutoff],
   ...(meta.status?[[words.status,meta.status]]:[]),[words.reference,shortDigest(rows)],[words.digest,digest(rows)],[words.generated,meta.generated]]}
 ]});
}

function save(name:string,data:string|Uint8Array,type:string):void{
 const url=URL.createObjectURL(new Blob([data as BlobPart],{type}));
 const a=document.createElement("a");
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** Recorded first, then saved. A refusal saves nothing. */
export async function recordedDownload(kind:"EXPORT_CSV"|"EXPORT_XLSX",subjects:OutputSubject[],file:{name:string;data:string|Uint8Array}):Promise<Recorded>{
 const done=await recordAll(kind,subjects);
 if(!done.ok)return done;
 save(file.name,file.data,kind==="EXPORT_CSV"?"text/csv;charset=utf-8":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
 return done;
}
