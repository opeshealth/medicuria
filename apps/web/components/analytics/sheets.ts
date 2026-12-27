// Builds the sheet (see SheetPreview) for each statistics view: text in the screen's language and the hospital's date format for the eye,
// and plain values (ISO days, undecorated numbers) for the exported file.
import {showValue} from "../../lib/analytics/client";
import {enumLabel,translate} from "../../lib/analytics/i18n";
import type {Lang} from "../../lib/analytics/i18n";
import {facilityToday} from "../../lib/facility-profile";
import {dimLabel,fmtDay,fmtTime,humanize} from "./ui";
import type {Sheet} from "./SheetPreview";

type Named={nameEn?:string;nameFr?:string;metricKey?:string};
const name=(lang:Lang,r:Named)=>(lang==="fr"?r.nameFr:r.nameEn)??r.nameEn??humanize(r.metricKey);
const L=(lang:Lang,en:string,fr:string)=>lang==="fr"?fr:en;
const hidden=(state:string)=>state==="SUPPRESSED"||state==="NO_DATA";
/** A period in words, the same on every sheet and list. */
export const span=(lang:Lang,from:string,to:string)=>lang==="fr"?`Du ${fmtDay(from)} au ${fmtDay(to)}`:`${fmtDay(from)} to ${fmtDay(to)}`;
const today=()=>facilityToday();
const day=(v:string)=>String(v??"").slice(0,10);
const raw=(v:string|number|null|undefined)=>v===null||v===undefined?"":String(v).trim();
const stale=(lang:Lang)=>L(lang," (source stale)"," (source périmée)");

export type TileRow=Named&{unit:string;periodStart:string;periodEnd:string;state:string;numerator:string|null;value:string|null;cohortSize:number;unknownCount:number;stale:boolean;computedAt:string};
/** The indicators of the dashboard, one row each. */
export function tilesSheet(lang:Lang,title:string,tiles:TileRow[]):Sheet{
 const t=(k:Parameters<typeof translate>[1])=>translate(lang,k);
 const state=(x:TileRow)=>enumLabel(lang,"state",x.state)+(x.stale?stale(lang):"");
 return {title,day:today(),period:L(lang,"Latest period of each indicator","Dernière période de chaque indicateur"),numeric:[2,3],
  columns:[t("an.metric"),t("db.period"),L(lang,"Value","Valeur"),t("an.cohort"),t("common.status"),t("db.computed")],
  rows:tiles.map(x=>[name(lang,x),span(lang,x.periodStart,x.periodEnd),hidden(x.state)?"":showValue(x,lang),x.state==="SUPPRESSED"?"":String(x.cohortSize),state(x),fmtTime(lang,x.computedAt)]),
  csvRows:tiles.map(x=>[name(lang,x),`${day(x.periodStart)}/${day(x.periodEnd)}`,hidden(x.state)?"":raw(x.value??x.numerator),x.state==="SUPPRESSED"?"":String(x.cohortSize),state(x),x.computedAt]),
  notes:[],record:{subject:"DASHBOARD"}};
}

export type RunRow={dimensionKey:string;currency:string|null;state:string;numerator:string|null;denominator:string|null;value:string|null;cohortSize:number};
export type RunLike={id:string;reportKey:string;reportVersion:number;nameEn:string;nameFr:string;periodStart:string;periodEnd:string;result?:{sections:{metricKey:string;state:string;rows:RunRow[]}[]}|null};
/** The result of one report run: every indicator and every group of it. */
export function runSheet(lang:Lang,run:RunLike):Sheet{
 const t=(k:Parameters<typeof translate>[1])=>translate(lang,k);
 const rows:string[][]=[],csvRows:string[][]=[];
 for(const s of run.result?.sections??[])for(const r of s.rows){
  const head=[humanize(s.metricKey),dimLabel(lang,r.dimensionKey),(r.currency??"").trim()];
  const tail=[r.state==="SUPPRESSED"?"":String(r.cohortSize),enumLabel(lang,"state",r.state)];
  rows.push([...head,hidden(r.state)?"":showValue({...r,unit:r.denominator!==null?"PERCENT":"COUNT"},lang),...tail]);
  csvRows.push([...head,hidden(r.state)?"":raw(r.value),...tail]);
 }
 return {title:name(lang,run),day:run.periodStart,period:span(lang,run.periodStart,run.periodEnd),numeric:[3,4],
  columns:[t("an.metric"),t("an.dimension"),t("an.currency"),L(lang,"Value","Valeur"),t("an.cohort"),t("common.status")],
  rows,csvRows,notes:[`${L(lang,"Report version","Version du rapport")} ${run.reportVersion}`],record:{subject:"RUN",runId:run.id}};
}

export type ValueLike={periodStart:string;periodEnd:string;dimensionKey:string;currency?:string|null;state:string;unit:string;value:string|number|null;numerator:string|number|null;cohortSize:number;unknownCount?:number|null};
/** One indicator over a period, as shown on the clinical and financial screens. */
export function valuesSheet(lang:Lang,domain:string,title:string,from:string,to:string,rows:ValueLike[],currency:string):Sheet{
 const t=(k:Parameters<typeof translate>[1])=>translate(lang,k);
 const tail=(r:ValueLike)=>[r.state==="SUPPRESSED"?"":String(r.cohortSize),r.unknownCount===null||r.unknownCount===undefined?"":String(r.unknownCount),enumLabel(lang,"state",r.state)];
 return {title,day:from,period:span(lang,from,to)+(currency?` · ${currency}`:""),numeric:[3,4,5],
  columns:[t("common.from"),t("common.to"),t("an.dimension"),L(lang,"Value","Valeur"),t("an.cohort"),t("an.unknown"),t("common.status")],
  rows:rows.map(r=>[fmtDay(r.periodStart),fmtDay(r.periodEnd),dimLabel(lang,r.dimensionKey),hidden(r.state)?"":showValue(r,lang),...tail(r)]),
  csvRows:rows.map(r=>[day(r.periodStart),day(r.periodEnd),dimLabel(lang,r.dimensionKey),hidden(r.state)?"":raw(r.value??r.numerator),...tail(r)]),
  notes:[],record:{subject:"METRIC_VALUES",domain,...(day(from)&&day(to)?{periodStart:day(from),periodEnd:day(to)}:{})}};
}
