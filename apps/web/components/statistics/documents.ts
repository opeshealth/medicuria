// What a statistics document is on its way to the screen, the printer or a file, and the monthly activity report (RMA) laid over its rows.
import {buildRma} from "../../lib/statistics/rma.mjs";
import {noteFields,templateIdentity,usableLayout} from "../../lib/statistics/report-forms.mjs";
import draft from "../../lib/statistics/rma-template.draft.json";
import draftFirst from "../../lib/statistics/rma-template.draft-0.1.json";
import type {FlatRow,RmaDocument,RmaTemplate,StatIndicator,StatResponse} from "../../lib/statistics/types";
import type {OutputSubject} from "./download";
import {digest,flatRows} from "../../lib/statistics/table.mjs";
import {applyPaperRegisters} from "../../lib/statistics/paper.mjs";
import {loadPaperTotals} from "../../lib/statistics/reports";
import {loadArea} from "../../lib/statistics/client";
import type {Failure} from "../../lib/statistics/client";
import type {Identity,ReportContent,StatTemplate} from "../../lib/statistics/reports";
import type {StatArea} from "../../lib/statistics/types";

/** The configurable RMA template in use. It is a draft: the hospital's assigned official form has not been supplied. */
export const RMA_TEMPLATE=draft as unknown as RmaTemplate;
/** The draft layout a stored report was prepared with: a report signed on version 0.1 is still drawn on it, as it was signed. */
export function draftOf(report:{templateVersion?:string|null;content?:{template?:{version?:string}}|null}|null|undefined):RmaTemplate{
 const version=report?.templateVersion||report?.content?.template?.version;
 return version===draftFirst.version?draftFirst as unknown as RmaTemplate:RMA_TEMPLATE;
}
/** The template recorded with a report that has no form of its own: the flat table of figures. */
export const FLAT_TEMPLATE=Object.freeze({key:"statistics-flat",version:"1"});

export type StatDoc={
 title:string;
 /** The middle of the file name: medicuria-<name>-<from>_<to>. */
 name:string;
 periodStart:string;periodEnd:string;
 /** The instant the figures were read (ISO), empty when not known. */
 cutoff:string;
 /** Status and revision in words, as printed. */
 status:string;revision:string;
 rows:FlatRow[];
 /** What is written to the audit trail before this document is printed or saved. */
 subjects:OutputSubject[];
 rma?:RmaDocument|null;
 /** The assigned form `rma` was laid out with; absent or null for the draft layout, whose note then says it is a draft. */
 layout?:RmaTemplate|null;
 /** The name and revision of the assigned form, in words; empty when there is none. */
 form?:string;
 /** A stored report only. The facility identity written at its signature; absent or null: the settings in force now are printed. */
 identity?:Identity|null;
 /** A stored report only: who prepared, approved and submitted it, from the workflow record. `name` and `at` are empty for a step not yet done. */
 signatures?:Signature[];
 /** A stored report with inpatient figures only: how the patients in the wards were counted, in words. */
 counted?:string;
};
export type Signature={role:"prepared"|"approved"|"submitted";name:string;title:string|null;at:string};

/** The earliest cut-off among rows: the figures are complete up to that instant. */
export function earliestCutoff(rows:FlatRow[]):string{
 return rows.reduce((min,r)=>r.cutoff&&(min===""||r.cutoff<min)?r.cutoff:min,"");
}
/**
 * The rows as one response per endpoint area, which is what buildRma reads. Nothing is computed: each row goes back to the shape it came from,
 * so a stored report is laid out from its stored figures. An area with no rows is absent, and its cells read as missing.
 */
export function responsesFromRows(rows:FlatRow[]):Partial<Record<string,StatResponse>>{
 const out:Partial<Record<string,StatResponse>>={};
 const seen=new Map<string,Set<string>>();
 for(const r of rows){
  const area=r.area as StatResponse["area"];
  const res=out[r.area]??={area,from:r.periodStart,to:r.periodEnd,zone:"",cutoff:r.cutoff,indicators:[],rows:[],notCaptured:[],quality:[]};
  if(r.status==="NOT_CAPTURED"){
   res.notCaptured.push({key:r.indicatorKey,en:r.indicator,fr:r.indicator,reason:r.note as StatResponse["notCaptured"][number]["reason"]});
   continue;
  }
  const keys=seen.get(r.area)??new Set<string>();
  seen.set(r.area,keys);
  if(!keys.has(r.indicatorKey)){
   keys.add(r.indicatorKey);
   res.indicators.push({key:r.indicatorKey,en:r.indicator,fr:r.indicator,unit:(r.unit||"COUNT") as StatIndicator["unit"],counts:(r.counts||"EVENTS") as StatIndicator["counts"]});
  }
  res.rows.push({indicator:r.indicatorKey,breakdown:r.dims,value:r.value===""?null:r.value,numerator:r.numerator===""?null:r.numerator,
   denominator:r.denominator===""?null:r.denominator,status:r.status,...noteFields(r.note)});
 }
 return out;
}
/** The rows laid over an assigned form, or over the draft layout when none is given; null when the layout cannot be used. `currency` is the hospital's setting. */
export function rmaDocument(rows:FlatRow[],lang:string,layout?:RmaTemplate|null,currency:string|null=null):RmaDocument|null{
 try{return layout?buildRma(layout,responsesFromRows(rows),lang,currency):buildRma(RMA_TEMPLATE,responsesFromRows(rows),lang,currency);}catch{return null;}
}
/**
 * What a new report is prepared on. With a form in force for its period: that version (sent as `templateId`) and its layout.
 * Without one: the draft layout for the monthly activity report, the flat table of figures for every other type.
 * `unusable` says the form in force cannot be drawn; nothing is saved on it and nothing else is put in its place.
 */
export function preparedOn(reportType:string,active:StatTemplate|null):
 {layout:RmaTemplate|null;unusable:boolean;send:{templateId?:string;templateKey:string;templateVersion:string};stored:{key:string;version:string}}{
 if(!active){
  const stored=templateFor(reportType);
  return {layout:reportType==="RMA_MONTHLY"?RMA_TEMPLATE:null,unusable:false,send:{templateKey:stored.key,templateVersion:stored.version},stored};
 }
 const layout=usableLayout(active),send=templateIdentity(active);
 return {layout,unusable:layout===null,send,stored:{key:send.templateKey,version:send.templateVersion}};
}

/** What is stored with a report: the rows, their digest, the template, the areas read, and what could not be read or is not captured. */
export function reportContent(rows:FlatRow[],responses:StatResponse[],template:{key:string;version:string},opts:{missingAreas:string[];withQuality:boolean}):ReportContent{
 const counted=responses.find(r=>r.censusMethod)?.censusMethod;
 return {rows,digest:digest(rows),...(counted?{censusMethod:counted}:{}),template:{key:template.key,version:template.version},areas:responses.map(r=>r.area),
  notCaptured:rows.filter(r=>r.status==="NOT_CAPTURED").length,missingAreas:opts.missingAreas,
  ...(opts.withQuality?{quality:responses.flatMap(r=>r.quality.map(q=>({area:r.area,key:q.key,en:q.en,fr:q.fr,count:q.count})))}:{})};
}
/** The template recorded with a report of a type. */
export function templateFor(reportType:string):{key:string;version:string}{
 return reportType==="RMA_MONTHLY"?{key:RMA_TEMPLATE.key,version:RMA_TEMPLATE.version}:FLAT_TEMPLATE;
}
/**
 * Reads the areas of a report again, now. The rows carry the indicator names in the language the stored rows were written in,
 * so that the service compares a revision with its original figure by figure and not name by name.
 * The totals entered from paper registers are laid over the figures as on every screen; when they cannot be read nothing is returned (area "paper").
 */
export async function recompute(areas:string[],period:{from:string;to:string},zone:string|null,facility:string,stored:FlatRow[],lang:string):
 Promise<{ok:true;rows:FlatRow[];responses:StatResponse[];cutoff:string}|{ok:false;area:string;failure:Failure}>{
 const read:StatResponse[]=[];
 const [paper,results]=await Promise.all([loadPaperTotals(period),Promise.all(areas.map(a=>loadArea(a as StatArea,{from:period.from,to:period.to,zone:zone??undefined})))]);
 for(let i=0;i<areas.length;i++){
  const r=results[i];
  if(!r.ok)return {ok:false,area:areas[i],failure:r};
  read.push(r.data);
 }
 if(paper.failure)return {ok:false,area:"paper",failure:paper.failure};
 const responses=applyPaperRegisters(read,paper.wards,paper.entries).responses;
 const known=new Map(stored.map(r=>[r.indicatorKey,r.indicator]));
 const score=(rows:FlatRow[])=>rows.reduce((n,r)=>n+(known.get(r.indicatorKey)===r.indicator?1:0),0);
 const en=flatRows(responses,facility,"en"),fr=flatRows(responses,facility,"fr");
 const rows=score(fr)>score(en)||(score(fr)===score(en)&&lang==="fr")?fr:en;
 return {ok:true,rows,responses,cutoff:earliestCutoff(rows)};
}
